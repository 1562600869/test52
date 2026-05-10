const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;

const strokes = [];
const users = new Map();

function generateUserId() {
  return 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

function generateRandomColor() {
  const letters = '0123456789ABCDEF';
  let color = '#';
  for (let i = 0; i < 6; i++) {
    color += letters[Math.floor(Math.random() * 16)];
  }
  return color;
}

const server = http.createServer((req, res) => {
  let filePath = '.' + req.url;
  if (filePath === './') {
    filePath = './public/index.html';
  } else {
    filePath = './public' + req.url;
  }

  const extname = String(path.extname(filePath)).toLowerCase();
  const contentType = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
  }[extname] || 'application/octet-stream';

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === 'ENOENT') {
        res.writeHead(404);
        res.end('Not Found');
      } else {
        res.writeHead(500);
        res.end('Server Error: ' + error.code);
      }
    } else {
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content, 'utf-8');
    }
  });
});

const wss = new WebSocket.Server({ server });

function broadcast(message, excludeClient = null) {
  wss.clients.forEach((client) => {
    if (client !== excludeClient && client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(message));
    }
  });
}

function broadcastToAll(message) {
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(message));
    }
  });
}

let clearVotes = null;
let clearRequesterId = null;
let clearRequesterColor = null;

function getUserList() {
  const list = [];
  users.forEach((user, id) => {
    list.push({
      id,
      color: user.color,
    });
  });
  return list;
}

wss.on('connection', (ws) => {
  const userId = generateUserId();
  const userColor = generateRandomColor();
  
  users.set(userId, { ws, color: userColor });
  
  const initData = {
    type: 'init',
    userId,
    color: userColor,
    strokes: strokes,
    users: getUserList(),
  };
  
  if (clearVotes !== null) {
    initData.pendingClear = {
      requesterId: clearRequesterId,
      requesterColor: clearRequesterColor,
      totalUsers: users.size,
      confirmedCount: clearVotes.size,
    };
  }
  
  ws.send(JSON.stringify(initData));
  
  broadcast({
    type: 'userJoined',
    user: { id: userId, color: userColor },
    users: getUserList(),
  }, ws);
  
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      switch (data.type) {
        case 'stroke':
          strokes.push(data.stroke);
          broadcast({
            type: 'stroke',
            stroke: data.stroke,
          }, ws);
          break;
          
        case 'requestClear':
          if (clearVotes !== null) break;
          clearVotes = new Set();
          clearVotes.add(userId);
          clearRequesterId = userId;
          clearRequesterColor = userColor;
          broadcastToAll({
            type: 'clearRequested',
            requesterId: userId,
            requesterColor: userColor,
            totalUsers: users.size,
          });
          break;
          
        case 'confirmClear':
          if (clearVotes === null) break;
          clearVotes.add(userId);
          if (clearVotes.size >= users.size) {
            strokes.length = 0;
            clearVotes = null;
            clearRequesterId = null;
            clearRequesterColor = null;
            broadcastToAll({
              type: 'canvasCleared',
            });
          } else {
            broadcastToAll({
              type: 'clearVoteUpdate',
              confirmedCount: clearVotes.size,
              totalUsers: users.size,
            });
          }
          break;
          
        case 'rejectClear':
          if (clearVotes === null) break;
          clearVotes = null;
          clearRequesterId = null;
          clearRequesterColor = null;
          broadcastToAll({
            type: 'clearRejected',
          });
          break;
          
        default:
          break;
      }
    } catch (e) {
      console.error('Error parsing message:', e);
    }
  });
  
  ws.on('close', () => {
    users.delete(userId);
    
    if (clearVotes !== null) {
      clearVotes.delete(userId);
      if (clearVotes.size > 0 && clearVotes.size >= users.size) {
        strokes.length = 0;
        clearVotes = null;
        clearRequesterId = null;
        clearRequesterColor = null;
        broadcastToAll({
          type: 'canvasCleared',
        });
      } else if (clearVotes.size === 0) {
        clearVotes = null;
        clearRequesterId = null;
        clearRequesterColor = null;
        broadcastToAll({
          type: 'clearRejected',
        });
      }
    }
    
    broadcast({
      type: 'userLeft',
      userId,
      users: getUserList(),
    }, ws);
  });
});

server.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
});
