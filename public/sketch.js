let ws;
let myUserId = '';
let myColor = '#000000';
let currentTool = 'brush';
let brushSize = 5;
let currentColor = '#000000';
let isDrawing = false;
let currentPoints = [];
let allStrokes = [];
let onlineUsers = [];
let pendingClearRequest = false;

function setup() {
  const canvasWrapper = document.getElementById('canvas-wrapper');
  const width = canvasWrapper.clientWidth - 30;
  const height = canvasWrapper.clientHeight - 30;
  const canvas = createCanvas(width, height);
  canvas.parent('canvas-wrapper');
  
  background(255);
  
  connectWebSocket();
  setupEventListeners();
}

function windowResized() {
  const canvasWrapper = document.getElementById('canvas-wrapper');
  const width = canvasWrapper.clientWidth - 30;
  const height = canvasWrapper.clientHeight - 30;
  
  const tempCanvas = createGraphics(width, height);
  tempCanvas.background(255);
  
  allStrokes.forEach(stroke => {
    drawStrokeOnGraphics(stroke, tempCanvas);
  });
  
  resizeCanvas(width, height);
  background(255);
  image(tempCanvas, 0, 0);
}

function connectWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${protocol}//${window.location.host}`;
  
  ws = new WebSocket(wsUrl);
  
  ws.onopen = () => {
    console.log('WebSocket 连接成功');
  };
  
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    handleWebSocketMessage(data);
  };
  
  ws.onclose = () => {
    console.log('WebSocket 连接关闭，尝试重新连接...');
    setTimeout(connectWebSocket, 2000);
  };
  
  ws.onerror = (error) => {
    console.error('WebSocket 错误:', error);
  };
}

function handleWebSocketMessage(data) {
  switch (data.type) {
    case 'init':
      myUserId = data.userId;
      myColor = data.color;
      currentColor = data.color;
      document.getElementById('color-picker').value = data.color;
      allStrokes = data.strokes || [];
      onlineUsers = data.users || [];
      redrawCanvas();
      updateUserInfo();
      updateUsersList();
      
      if (data.pendingClear) {
        if (data.pendingClear.requesterId !== myUserId) {
          showClearRequestModal(data.pendingClear.requesterColor);
        } else {
          showClearWaitingModal(data.pendingClear.totalUsers);
        }
        updateClearVoteStatus(data.pendingClear.confirmedCount, data.pendingClear.totalUsers);
        pendingClearRequest = true;
      }
      break;
      
    case 'stroke':
      allStrokes.push(data.stroke);
      drawStroke(data.stroke);
      break;
      
    case 'userJoined':
      onlineUsers = data.users;
      updateUsersList();
      break;
      
    case 'userLeft':
      onlineUsers = data.users;
      updateUsersList();
      break;
      
    case 'clearRequested':
      if (data.requesterId !== myUserId) {
        showClearRequestModal(data.requesterColor);
      } else {
        showClearWaitingModal(data.totalUsers);
      }
      pendingClearRequest = true;
      break;
      
    case 'clearVoteUpdate':
      updateClearVoteStatus(data.confirmedCount, data.totalUsers);
      break;
      
    case 'clearRejected':
      hideClearModal();
      pendingClearRequest = false;
      break;
      
    case 'canvasCleared':
      allStrokes = [];
      background(255);
      hideClearModal();
      pendingClearRequest = false;
      break;
      
    default:
      break;
  }
}

function setupEventListeners() {
  document.getElementById('tool-brush').addEventListener('click', () => {
    currentTool = 'brush';
    document.getElementById('tool-brush').classList.add('active');
    document.getElementById('tool-eraser').classList.remove('active');
  });
  
  document.getElementById('tool-eraser').addEventListener('click', () => {
    currentTool = 'eraser';
    document.getElementById('tool-eraser').classList.add('active');
    document.getElementById('tool-brush').classList.remove('active');
  });
  
  document.getElementById('color-picker').addEventListener('input', (e) => {
    currentColor = e.target.value;
    currentTool = 'brush';
    document.getElementById('tool-brush').classList.add('active');
    document.getElementById('tool-eraser').classList.remove('active');
  });
  
  document.getElementById('stroke-size').addEventListener('input', (e) => {
    brushSize = parseInt(e.target.value);
    document.getElementById('stroke-size-value').textContent = brushSize;
  });
  
  document.getElementById('btn-clear').addEventListener('click', () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'requestClear' }));
    }
  });
  
  document.getElementById('btn-export').addEventListener('click', () => {
    saveCanvas('drawing', 'png');
  });
  
  document.getElementById('btn-confirm-clear').addEventListener('click', () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'confirmClear' }));
    }
  });
  
  document.getElementById('btn-cancel-clear').addEventListener('click', () => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'rejectClear' }));
    }
    hideClearModal();
    pendingClearRequest = false;
  });
}

function updateUserInfo() {
  const userInfo = document.getElementById('user-info');
  userInfo.innerHTML = `
    <div class="color-dot" style="background-color: ${myColor}"></div>
    <span class="user-id">${myUserId}</span>
  `;
}

function updateUsersList() {
  document.getElementById('user-count').textContent = onlineUsers.length;
  
  const usersList = document.getElementById('users-list');
  usersList.innerHTML = onlineUsers.map(user => `
    <div class="user-item">
      <div class="color-dot" style="background-color: ${user.color}"></div>
      <span class="user-id">${user.id.substring(0, 15)}...</span>
      ${user.id === myUserId ? '<span class="self-badge">我</span>' : ''}
    </div>
  `).join('');
}

function showClearRequestModal(requesterColor) {
  const modal = document.getElementById('clear-modal');
  const title = document.getElementById('clear-modal-title');
  const message = document.getElementById('clear-modal-message');
  const voteStatus = document.getElementById('clear-vote-status');
  const confirmBtn = document.getElementById('btn-confirm-clear');
  const cancelBtn = document.getElementById('btn-cancel-clear');
  
  title.textContent = '有人请求清空画布';
  message.innerHTML = `用户 <span style="color: ${requesterColor}; font-weight: bold;">(${requesterColor})</span> 请求清空画布，是否确认？`;
  voteStatus.classList.add('hidden');
  confirmBtn.style.display = 'block';
  cancelBtn.style.display = 'block';
  
  modal.classList.remove('hidden');
}

function showClearWaitingModal(totalUsers) {
  const modal = document.getElementById('clear-modal');
  const title = document.getElementById('clear-modal-title');
  const message = document.getElementById('clear-modal-message');
  const voteStatus = document.getElementById('clear-vote-status');
  const confirmBtn = document.getElementById('btn-confirm-clear');
  const cancelBtn = document.getElementById('btn-cancel-clear');
  
  title.textContent = '等待其他用户确认';
  message.textContent = '已发送清空请求，等待所有在线用户确认...';
  voteStatus.classList.remove('hidden');
  document.getElementById('confirmed-count').textContent = '1';
  document.getElementById('total-users').textContent = totalUsers;
  confirmBtn.style.display = 'none';
  cancelBtn.style.display = 'block';
  
  modal.classList.remove('hidden');
}

function updateClearVoteStatus(confirmedCount, totalUsers) {
  document.getElementById('confirmed-count').textContent = confirmedCount;
  document.getElementById('total-users').textContent = totalUsers;
}

function hideClearModal() {
  document.getElementById('clear-modal').classList.add('hidden');
}

function mousePressed() {
  if (mouseX >= 0 && mouseX <= width && mouseY >= 0 && mouseY <= height) {
    isDrawing = true;
    currentPoints = [
      { x: mouseX, y: mouseY }
    ];
  }
}

function mouseDragged() {
  if (!isDrawing) return;
  
  currentPoints.push({ x: mouseX, y: mouseY });
  
  if (currentPoints.length >= 3) {
    const lastThree = currentPoints.slice(-3);
    const smoothPoints = smoothLine(lastThree);
    
    drawPartialStroke(smoothPoints);
  }
}

function mouseReleased() {
  if (!isDrawing) return;
  
  isDrawing = false;
  
  if (currentPoints.length >= 2) {
    const smoothPoints = smoothLine(currentPoints);
    
    const strokeData = {
      userId: myUserId,
      color: currentTool === 'eraser' ? '#FFFFFF' : currentColor,
      size: brushSize,
      isEraser: currentTool === 'eraser',
      points: smoothPoints
    };
    
    allStrokes.push(strokeData);
    drawStroke(strokeData);
    
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({
        type: 'stroke',
        stroke: strokeData
      }));
    }
  }
  
  currentPoints = [];
}

function touchStarted() {
  if (touches.length > 0) {
    const touch = touches[0];
    if (touch.x >= 0 && touch.x <= width && touch.y >= 0 && touch.y <= height) {
      isDrawing = true;
      currentPoints = [
        { x: touch.x, y: touch.y }
      ];
    }
  }
  return false;
}

function touchMoved() {
  if (!isDrawing || touches.length === 0) return;
  
  const touch = touches[0];
  currentPoints.push({ x: touch.x, y: touch.y });
  
  if (currentPoints.length >= 3) {
    const lastThree = currentPoints.slice(-3);
    const smoothPoints = smoothLine(lastThree);
    drawPartialStroke(smoothPoints);
  }
  return false;
}

function touchEnded() {
  mouseReleased();
  return false;
}

function smoothLine(points) {
  if (points.length < 2) return points;
  
  const result = [];
  const n = points.length;
  
  result.push({ x: points[0].x, y: points[0].y });
  
  for (let i = 0; i < n - 1; i++) {
    const p0 = i > 0 ? points[i - 1] : points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = i < n - 2 ? points[i + 2] : points[i + 1];
    
    const steps = 10;
    for (let t = 0; t < steps; t++) {
      const u = t / steps;
      const x = catmullRom(p0.x, p1.x, p2.x, p3.x, u);
      const y = catmullRom(p0.y, p1.y, p2.y, p3.y, u);
      result.push({ x, y });
    }
  }
  
  result.push({ x: points[n - 1].x, y: points[n - 1].y });
  
  return result;
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function drawPartialStroke(points) {
  if (points.length < 2) return;
  
  noFill();
  strokeWeight(brushSize);
  stroke(currentTool === 'eraser' ? '#FFFFFF' : currentColor);
  strokeCap(ROUND);
  strokeJoin(ROUND);
  
  beginShape();
  for (const point of points) {
    vertex(point.x, point.y);
  }
  endShape();
}

function drawStroke(stroke) {
  drawStrokeOnCanvas(stroke);
}

function drawStrokeOnCanvas(strokeData) {
  if (!strokeData.points || strokeData.points.length < 2) return;
  
  noFill();
  strokeWeight(strokeData.size);
  stroke(strokeData.color);
  strokeCap(ROUND);
  strokeJoin(ROUND);
  
  beginShape();
  for (const point of strokeData.points) {
    vertex(point.x, point.y);
  }
  endShape();
}

function drawStrokeOnGraphics(strokeData, graphics) {
  if (!strokeData.points || strokeData.points.length < 2) return;
  
  graphics.noFill();
  graphics.strokeWeight(strokeData.size);
  graphics.stroke(strokeData.color);
  graphics.strokeCap(ROUND);
  graphics.strokeJoin(ROUND);
  
  graphics.beginShape();
  for (const point of strokeData.points) {
    graphics.vertex(point.x, point.y);
  }
  graphics.endShape();
}

function redrawCanvas() {
  background(255);
  for (const stroke of allStrokes) {
    drawStrokeOnCanvas(stroke);
  }
}

function draw() {
}
