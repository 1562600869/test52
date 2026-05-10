const WebSocket = require('ws');

const WS_URL = 'ws://localhost:3000';

function createClient(name) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    const client = {
      ws,
      name,
      userId: null,
      color: null,
      strokes: [],
      users: [],
      messages: [],
      pendingClear: null,
      sendStroke: function(stroke) {
        this.strokes.push(stroke);
        ws.send(JSON.stringify({ type: 'stroke', stroke }));
      },
    };
    
    ws.on('open', () => {
      console.log(`[${name}] 连接成功`);
    });
    
    ws.on('message', (data) => {
      const msg = JSON.parse(data);
      client.messages.push(msg);
      
      switch (msg.type) {
        case 'init':
          client.userId = msg.userId;
          client.color = msg.color;
          client.strokes = [...(msg.strokes || [])];
          client.users = [...(msg.users || [])];
          client.pendingClear = msg.pendingClear || null;
          console.log(`[${name}] 初始化完成 - 用户ID: ${msg.userId}, 颜色: ${msg.color}`);
          console.log(`[${name}] 已有笔迹数: ${client.strokes.length}, 在线用户: ${client.users.length}`);
          if (msg.pendingClear) {
            console.log(`[${name}] 有待处理的清空请求`);
          }
          resolve(client);
          break;
          
        case 'stroke':
          client.strokes.push(msg.stroke);
          console.log(`[${name}] 收到新笔迹 (用户: ${msg.stroke.userId.substring(0, 8)}...)`);
          break;
          
        case 'userJoined':
          client.users = msg.users;
          console.log(`[${name}] 用户加入，当前在线: ${client.users.length}`);
          break;
          
        case 'userLeft':
          client.users = msg.users;
          console.log(`[${name}] 用户离开，当前在线: ${client.users.length}`);
          break;
          
        case 'clearRequested':
          client.pendingClear = {
            requesterId: msg.requesterId,
            requesterColor: msg.requesterColor,
            totalUsers: msg.totalUsers,
            confirmedCount: 1,
          };
          console.log(`[${name}] 收到清空请求 (请求者: ${msg.requesterId.substring(0, 8)}...)`);
          break;
          
        case 'clearVoteUpdate':
          if (client.pendingClear) {
            client.pendingClear.confirmedCount = msg.confirmedCount;
            client.pendingClear.totalUsers = msg.totalUsers;
          }
          console.log(`[${name}] 投票更新: ${msg.confirmedCount}/${msg.totalUsers}`);
          break;
          
        case 'clearRejected':
          client.pendingClear = null;
          console.log(`[${name}] 清空请求被拒绝`);
          break;
          
        case 'canvasCleared':
          client.strokes = [];
          client.pendingClear = null;
          console.log(`[${name}] 画布已清空`);
          break;
      }
    });
    
    ws.on('error', (error) => {
      reject(error);
    });
  });
}

function createTestStroke(userId, color, size) {
  return {
    userId,
    color,
    size,
    isEraser: false,
    points: [
      { x: 100, y: 100 },
      { x: 150, y: 150 },
      { x: 200, y: 120 },
      { x: 250, y: 180 },
    ],
  };
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runTests() {
  console.log('='.repeat(60));
  console.log('开始测试多人协同涂鸦画板');
  console.log('='.repeat(60));
  
  try {
    console.log('\n--- 测试 1: 连接和初始化 ---');
    const client1 = await createClient('用户A');
    await delay(500);
    
    console.log('\n--- 测试 2: 第二个用户加入 ---');
    const client2 = await createClient('用户B');
    await delay(500);
    
    console.log('\n--- 验证用户列表 ---');
    console.log(`用户A看到的在线用户数: ${client1.users.length}`);
    console.log(`用户B看到的在线用户数: ${client2.users.length}`);
    if (client1.users.length === 2 && client2.users.length === 2) {
      console.log('✅ 用户列表同步正确');
    } else {
      console.log('❌ 用户列表同步错误');
    }
    
    console.log('\n--- 测试 3: 实时同步笔迹 ---');
    const testStroke = createTestStroke(client1.userId, client1.color, 5);
    client1.sendStroke(testStroke);
    await delay(500);
    
    console.log(`用户A的笔迹数: ${client1.strokes.length}`);
    console.log(`用户B的笔迹数: ${client2.strokes.length}`);
    if (client2.strokes.length === 1) {
      console.log('✅ 笔迹实时同步成功');
    } else {
      console.log('❌ 笔迹实时同步失败');
    }
    
    console.log('\n--- 测试 4: 新用户全量同步 ---');
    const client3 = await createClient('用户C');
    await delay(500);
    
    console.log(`新用户C看到的笔迹数: ${client3.strokes.length}`);
    if (client3.strokes.length === 1) {
      console.log('✅ 新用户全量同步成功');
    } else {
      console.log('❌ 新用户全量同步失败');
    }
    
    console.log('\n--- 测试 5: 清空画布投票机制 ---');
    console.log('用户A请求清空画布...');
    client1.ws.send(JSON.stringify({ type: 'requestClear' }));
    await delay(500);
    
    console.log(`用户A是否有待处理请求: ${client1.pendingClear !== null}`);
    console.log(`用户B是否有待处理请求: ${client2.pendingClear !== null}`);
    console.log(`用户C是否有待处理请求: ${client3.pendingClear !== null}`);
    
    if (client1.pendingClear && client2.pendingClear && client3.pendingClear) {
      console.log('✅ 清空请求广播成功');
    } else {
      console.log('❌ 清空请求广播失败');
    }
    
    console.log('\n用户B确认清空...');
    client2.ws.send(JSON.stringify({ type: 'confirmClear' }));
    await delay(500);
    
    console.log(`当前投票: ${client1.pendingClear?.confirmedCount}/${client1.pendingClear?.totalUsers}`);
    
    console.log('\n用户C确认清空...');
    client3.ws.send(JSON.stringify({ type: 'confirmClear' }));
    await delay(500);
    
    console.log(`用户A的笔迹数: ${client1.strokes.length}`);
    console.log(`用户B的笔迹数: ${client2.strokes.length}`);
    console.log(`用户C的笔迹数: ${client3.strokes.length}`);
    
    if (client1.strokes.length === 0 && client2.strokes.length === 0 && client3.strokes.length === 0) {
      console.log('✅ 清空画布投票机制正常工作');
    } else {
      console.log('❌ 清空画布投票机制失败');
    }
    
    console.log('\n--- 测试 6: 拒绝清空画布 ---');
    const stroke2 = createTestStroke(client1.userId, client1.color, 8);
    client1.sendStroke(stroke2);
    await delay(500);
    
    console.log('添加新笔迹后，用户A再次请求清空...');
    client1.ws.send(JSON.stringify({ type: 'requestClear' }));
    await delay(500);
    
    console.log('用户B拒绝清空...');
    client2.ws.send(JSON.stringify({ type: 'rejectClear' }));
    await delay(500);
    
    console.log(`用户A的笔迹数: ${client1.strokes.length}`);
    console.log(`用户A是否有待处理请求: ${client1.pendingClear !== null}`);
    
    if (client1.strokes.length === 1 && client1.pendingClear === null) {
      console.log('✅ 拒绝清空机制正常工作');
    } else {
      console.log('❌ 拒绝清空机制失败');
    }
    
    console.log('\n--- 测试 7: 用户断开连接 ---');
    client3.ws.close();
    await delay(500);
    
    console.log(`用户A看到的在线用户数: ${client1.users.length}`);
    console.log(`用户B看到的在线用户数: ${client2.users.length}`);
    
    if (client1.users.length === 2 && client2.users.length === 2) {
      console.log('✅ 用户离开通知正常工作');
    } else {
      console.log('❌ 用户离开通知失败');
    }
    
    console.log('\n' + '='.repeat(60));
    console.log('所有测试完成！');
    console.log('='.repeat(60));
    
    client1.ws.close();
    client2.ws.close();
    
  } catch (error) {
    console.error('测试失败:', error);
    process.exit(1);
  }
}

runTests();
