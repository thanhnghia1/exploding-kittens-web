const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

// In-memory room storage
const rooms = new Map();

// Generate random room code (6 characters)
function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// Create a new deck of 52 cards numbered 01-52
function createDeck() {
  const deck = [];
  for (let i = 1; i <= 52; i++) {
    deck.push(i.toString().padStart(2, '0'));
  }
  return deck;
}

// Shuffle array (Fisher-Yates)
function shuffleArray(array) {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// Deal cards to players
function dealCards(players) {
  const deck = shuffleArray(createDeck());
  const hands = {};
  let cardIndex = 0;
  players.forEach(playerId => {
    hands[playerId] = deck.slice(cardIndex, cardIndex + 5);
    cardIndex += 5;
  });
  return hands;
}

// Get room state for a specific player
function getRoomStateForPlayer(room, playerId) {
  const isHost = room.host === playerId;
  const playerSeat = room.seats.findIndex(s => s.playerId === playerId);
  const myCards = room.hands[playerId] || [];
  const seats = room.seats.map((seat) => {
    if (seat.playerId === playerId) {
      return { ...seat, isMe: true, cards: myCards, cardCount: myCards.length };
    } else if (seat.playerId) {
      return { ...seat, isMe: false, cards: [], cardCount: room.hands[seat.playerId]?.length || 0 };
    } else {
      return { ...seat, isMe: false, cards: [], cardCount: 0 };
    }
  });
  return {
    roomCode: room.code,
    host: room.host,
    seats,
    playerSeat,
    isHost,
    gamePhase: room.gamePhase,
    canDeal: room.seats.filter(s => s.playerId).length >= 2 && isHost
  };
}

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);
  let currentRoom = null;
  let currentPlayerId = null;
  
  // Create room
  socket.on('create-room', (data) => {
    const { playerName } = data;
    const roomCode = generateRoomCode();
    const playerId = socket.id;
    const room = {
      code: roomCode,
      host: playerId,
      seats: Array(10).fill(null).map(() => ({ playerId: null, playerName: '' })),
      hands: {},
      gamePhase: 'lobby',
      createdAt: Date.now()
    };
    room.seats[0] = { playerId, playerName };
    rooms.set(roomCode, room);
    currentRoom = roomCode;
    currentPlayerId = playerId;
    socket.join(roomCode);
    const state = getRoomStateForPlayer(room, playerId);
    socket.emit('room-created', { success: true, room: state });
    console.log(`Room ${roomCode} created by ${playerName} (${playerId})`);
  });
  
  // Join room
  socket.on('join-room', (data) => {
    const { roomCode, playerName } = data;
    const room = rooms.get(roomCode.toUpperCase());
    const playerId = socket.id;
    if (!room) {
      socket.emit('join-room-result', { success: false, error: 'Phòng không tồn tại' });
      return;
    }
    if (room.seats.filter(s => s.playerId).length >= 10) {
      socket.emit('join-room-result', { success: false, error: 'Phòng đã đầy (tối đa 10 người)' });
      return;
    }
    const emptySeatIndex = room.seats.findIndex(s => s.playerId === null);
    if (emptySeatIndex === -1) {
      socket.emit('join-room-result', { success: false, error: 'Không có ghế trống' });
      return;
    }
    room.seats[emptySeatIndex] = { playerId, playerName };
    currentRoom = roomCode.toUpperCase();
    currentPlayerId = playerId;
    socket.join(currentRoom);
    const state = getRoomStateForPlayer(room, playerId);
    socket.emit('join-room-result', { success: true, room: state });
    socket.to(currentRoom).emit('player-joined', getRoomStateForPlayer(room, room.host));
    console.log(`${playerName} joined room ${currentRoom} at seat ${emptySeatIndex}`);
  });
  
  // Reconnect
  socket.on('reconnect-room', (data) => {
    const { roomCode, playerName } = data;
    const room = rooms.get(roomCode.toUpperCase());
    const playerId = socket.id;
    if (!room) {
      socket.emit('reconnect-result', { success: false, error: 'Phòng không tồn tại' });
      return;
    }
    let seatIndex = room.seats.findIndex(s => s.playerName === playerName && s.playerId !== playerId);
    if (seatIndex === -1) {
      seatIndex = room.seats.findIndex(s => s.playerId === null);
    }
    if (seatIndex === -1) {
      socket.emit('reconnect-result', { success: false, error: 'Phòng đã đầy' });
      return;
    }
    if (room.seats[seatIndex].playerName === playerName) {
      room.seats[seatIndex].playerId = playerId;
    } else {
      room.seats[seatIndex] = { playerId, playerName };
    }
    currentRoom = roomCode.toUpperCase();
    currentPlayerId = playerId;
    socket.join(currentRoom);
    const state = getRoomStateForPlayer(room, playerId);
    socket.emit('reconnect-result', { success: true, room: state });
    socket.to(currentRoom).emit('player-joined', getRoomStateForPlayer(room, room.host));
    console.log(`${playerName} reconnected to room ${currentRoom} at seat ${seatIndex}`);
  });
  
  // Deal cards
  socket.on('deal-cards', () => {
    if (!currentRoom || !currentPlayerId) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    if (room.host !== currentPlayerId) {
      socket.emit('deal-result', { success: false, error: 'Chỉ chủ phòng mới được chia bài' });
      return;
    }
    const players = room.seats.filter(s => s.playerId).map(s => s.playerId);
    if (players.length < 2) {
      socket.emit('deal-result', { success: false, error: 'Cần ít nhất 2 người để chia bài' });
      return;
    }
    room.hands = dealCards(players);
    room.gamePhase = 'dealing';
    players.forEach(playerId => {
      const state = getRoomStateForPlayer(room, playerId);
      io.to(playerId).emit('cards-dealt', state);
    });
    console.log(`Cards dealt in room ${currentRoom}`);
  });
  
  // Re-deal cards
  socket.on('redeal-cards', () => {
    if (!currentRoom || !currentPlayerId) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    if (room.host !== currentPlayerId) {
      socket.emit('deal-result', { success: false, error: 'Chỉ chủ phòng mới được chia lại' });
      return;
    }
    const players = room.seats.filter(s => s.playerId).map(s => s.playerId);
    if (players.length < 2) {
      socket.emit('deal-result', { success: false, error: 'Cần ít nhất 2 người để chia bài' });
      return;
    }
    room.hands = dealCards(players);
    room.gamePhase = 'dealing';
    players.forEach(playerId => {
      const state = getRoomStateForPlayer(room, playerId);
      io.to(playerId).emit('cards-dealt', state);
    });
    console.log(`Cards re-dealt in room ${currentRoom}`);
  });
  
  // Back to lobby
  socket.on('back-to-lobby', () => {
    if (!currentRoom || !currentPlayerId) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    if (room.host !== currentPlayerId) {
      socket.emit('lobby-result', { success: false, error: 'Chỉ chủ phòng mới được về sảnh' });
      return;
    }
    room.gamePhase = 'lobby';
    room.hands = {};
    const players = room.seats.filter(s => s.playerId).map(s => s.playerId);
    players.forEach(playerId => {
      const state = getRoomStateForPlayer(room, playerId);
      io.to(playerId).emit('back-to-lobby', state);
    });
    console.log(`Back to lobby in room ${currentRoom}`);
  });
  
  // Disconnect
  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    if (currentRoom && currentPlayerId) {
      const room = rooms.get(currentRoom);
      if (room) {
        const seatIndex = room.seats.findIndex(s => s.playerId === currentPlayerId);
        if (seatIndex !== -1) {
          const playerName = room.seats[seatIndex].playerName;
          room.seats[seatIndex] = { playerId: null, playerName: '' };
          if (room.host === currentPlayerId) {
            const newHostSeat = room.seats.find(s => s.playerId);
            if (newHostSeat) {
              room.host = newHostSeat.playerId;
              console.log(`New host assigned in room ${currentRoom}: ${newHostSeat.playerId}`);
            } else {
              rooms.delete(currentRoom);
              console.log(`Room ${currentRoom} deleted (empty)`);
              return;
            }
          }
          const players = room.seats.filter(s => s.playerId).map(s => s.playerId);
          players.forEach(playerId => {
            const state = getRoomStateForPlayer(room, playerId);
            io.to(playerId).emit('player-left', state);
          });
          console.log(`${playerName} left room ${currentRoom}`);
        }
      }
    }
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', rooms: rooms.size });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Open http://localhost:${PORT} to play`);
});