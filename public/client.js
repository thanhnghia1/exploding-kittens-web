const socket = io();

let currentScreen = 'home';
let currentRoom = null;
let currentPlayerName = '';
let isHost = false;
let mySeatIndex = -1;

// Screen management
function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
  currentScreen = screenId;
}

// Error handling
function showError(message) {
  const errorEl = document.getElementById('errorMessage');
  errorEl.textContent = message;
  errorEl.classList.remove('hidden');
  setTimeout(() => errorEl.classList.add('hidden'), 5000);
}

function showLobbyMessage(message, type = 'success') {
  const msgEl = document.getElementById('lobbyMessage');
  msgEl.textContent = message;
  msgEl.className = 'lobby-message';
  if (type === 'full') msgEl.classList.add('full');
  else if (type === 'error') msgEl.classList.add('error');
  msgEl.classList.remove('hidden');
  if (type !== 'error') {
    setTimeout(() => msgEl.classList.add('hidden'), 3000);
  }
}

// Generate invite link
function getInviteLink(roomCode) {
  const url = new URL(window.location.href);
  url.searchParams.set('room', roomCode);
  return url.toString();
}

// Copy to clipboard
async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    showLobbyMessage('Đã sao chép link mời!', 'success');
  } catch (e) {
    showLobbyMessage('Không thể sao chép, hãy copy thủ công', 'error');
  }
}

// Save room info
function saveRoomInfo(roomCode, playerName) {
  localStorage.setItem('ek_room', roomCode);
  localStorage.setItem('ek_name', playerName);
}

// Render seats in lobby
function renderLobbySeats(seats, mySeatIndex, isHost) {
  const container = document.getElementById('seatsContainer');
  container.innerHTML = '';
  
  seats.forEach((seat, index) => {
    const seatEl = document.createElement('div');
    seatEl.className = 'seat';
    
    if (seat.playerId) {
      seatEl.classList.add('occupied');
      if (index === mySeatIndex) {
        seatEl.classList.add('me');
      }
    } else {
      seatEl.classList.add('empty');
    }
    
    let badgesHtml = '';
    if (seat.playerId) {
      if (index === mySeatIndex) badgesHtml += '<span class="seat-badge badge-me">Bạn</span>';
      if (isHost && seat.isHost) badgesHtml += '<span class="seat-badge badge-host">Chủ phòng</span>';
    }
    
    seatEl.innerHTML = `
      <span class="seat-number">Ghế ${index + 1}</span>
      <div class="seat-name">${seat.playerName || 'Trống'}</div>
      ${seat.playerId ? `
        <div class="seat-badges">${badgesHtml}</div>
        <div class="seat-card-count">${seat.cardCount > 0 ? seat.cardCount + ' lá bài' : ''}</div>
      ` : ''}
    `;
    
    container.appendChild(seatEl);
  });
}

// Render seats in dealing screen
function renderDealingSeats(seats, mySeatIndex, isHost) {
  const container = document.getElementById('seatsContainerDealing');
  container.innerHTML = '';
  
  seats.forEach((seat, index) => {
    const seatEl = document.createElement('div');
    seatEl.className = 'seat';
    
    if (seat.playerId) {
      seatEl.classList.add('occupied');
      if (index === mySeatIndex) {
        seatEl.classList.add('me');
      }
    } else {
      seatEl.classList.add('empty');
    }
    
    let cardsHtml = '';
    if (seat.cards && seat.cards.length > 0) {
      cardsHtml = '<div class="seat-cards">' + seat.cards.map(c => `<div class="card">${c}</div>`).join('') + '</div>';
    } else if (seat.cardCount > 0) {
      cardsHtml = '<div class="seat-cards">' + Array(seat.cardCount).fill('<div class="card card-back"></div>').join('') + '</div>';
    }
    
    let badgesHtml = '';
    if (seat.playerId) {
      if (index === mySeatIndex) badgesHtml += '<span class="seat-badge badge-me">Bạn</span>';
      if (isHost && seat.isHost) badgesHtml += '<span class="seat-badge badge-host">Chủ phòng</span>';
    }
    
    seatEl.innerHTML = `
      <span class="seat-number">Ghế ${index + 1}</span>
      <div class="seat-name">${seat.playerName || 'Trống'}</div>
      ${seat.playerId ? `
        <div class="seat-badges">${badgesHtml}</div>
        <div class="seat-card-count">${seat.cardCount > 0 ? seat.cardCount + ' lá bài' : ''}</div>
        ${cardsHtml}
      ` : ''}
    `;
    
    container.appendChild(seatEl);
  });
}

// Render my cards panel
function renderMyCards(cards) {
  const panel = document.getElementById('myCardsPanel');
  const container = document.getElementById('myCards');
  
  if (cards && cards.length > 0) {
    panel.classList.remove('hidden');
    container.innerHTML = cards.map(c => `<div class="card">${c}</div>`).join('');
  } else {
    panel.classList.add('hidden');
    container.innerHTML = '';
  }
}

// Update room code displays
function updateRoomCodeDisplays(roomCode) {
  document.getElementById('roomCodeDisplay').textContent = roomCode;
  document.getElementById('roomCodeDisplayDealing').textContent = roomCode;
}

// Update player count
function updatePlayerCounts(count) {
  document.getElementById('playerCount').textContent = count;
  document.getElementById('playerCountDealing').textContent = count;
}

// Update host actions visibility
function updateHostActions(room) {
  const hostActions = document.getElementById('hostActions');
  const hostActionsDealing = document.getElementById('hostActionsDealing');
  const btnDealCards = document.getElementById('btnDealCards');
  
  if (room.isHost) {
    hostActions.style.display = 'flex';
    hostActionsDealing.style.display = 'flex';
    btnDealCards.disabled = !room.canDeal;
  } else {
    hostActions.style.display = 'none';
    hostActionsDealing.style.display = 'none';
  }
}

// Handle room state update
function handleRoomState(room) {
  currentRoom = room.roomCode;
  isHost = room.isHost;
  mySeatIndex = room.playerSeat;
  
  updateRoomCodeDisplays(room.roomCode);
  updatePlayerCounts(room.seats.filter(s => s.playerId).length);
  updateHostActions(room);
  
  if (room.gamePhase === 'lobby') {
    showScreen('screen-lobby');
    renderLobbySeats(room.seats, room.playerSeat, room.isHost);
    
    const playerCount = room.seats.filter(s => s.playerId).length;
    if (playerCount === 10) {
      showLobbyMessage('Phòng đã đầy (10/10)', 'full');
    } else if (playerCount >= 2 && isHost) {
      showLobbyMessage('Đủ người, có thể chia bài!', 'success');
    }
  } else if (room.gamePhase === 'dealing') {
    showScreen('screen-dealing');
    renderDealingSeats(room.seats, room.playerSeat, room.isHost);
    renderMyCards(room.seats[room.playerSeat]?.cards || []);
  }
}

// Event Listeners
document.getElementById('btnCreateRoom').addEventListener('click', () => {
  const name = document.getElementById('playerName').value.trim();
  if (!name) {
    showError('Vui lòng nhập tên hiển thị');
    return;
  }
  currentPlayerName = name;
  saveRoomInfo('', name); // Will be updated after room created
  socket.emit('create-room', { playerName: name });
});

document.getElementById('btnJoinRoom').addEventListener('click', () => {
  document.getElementById('joinRoomForm').classList.toggle('hidden');
  document.getElementById('roomCodeInput').focus();
});

document.getElementById('btnConfirmJoin').addEventListener('click', () => {
  const name = document.getElementById('playerName').value.trim();
  const roomCode = document.getElementById('roomCodeInput').value.trim().toUpperCase();
  
  if (!name) {
    showError('Vui lòng nhập tên hiển thị');
    return;
  }
  if (!roomCode) {
    showError('Vui lòng nhập mã phòng');
    return;
  }
  
  currentPlayerName = name;
  saveRoomInfo(roomCode, name);
  socket.emit('join-room', { roomCode, playerName: name });
});

document.getElementById('btnCopyLink').addEventListener('click', () => {
  if (currentRoom) {
    copyToClipboard(getInviteLink(currentRoom));
  }
});

document.getElementById('btnDealCards').addEventListener('click', () => {
  socket.emit('deal-cards');
});

document.getElementById('btnReDeal').addEventListener('click', () => {
  socket.emit('redeal-cards');
});

document.getElementById('btnBackToLobby').addEventListener('click', () => {
  socket.emit('back-to-lobby');
});

function leaveRoom() {
  if (confirm('Bạn có chắc muốn rời phòng?')) {
    socket.disconnect();
    showScreen('screen-home');
    currentRoom = null;
    currentPlayerName = '';
    isHost = false;
    mySeatIndex = -1;
    localStorage.removeItem('ek_room');
    localStorage.removeItem('ek_name');
  }
}

document.getElementById('btnLeaveRoom').addEventListener('click', leaveRoom);
document.getElementById('btnLeaveRoomDealing').addEventListener('click', leaveRoom);

// Socket Events
socket.on('connect', () => {
  console.log('Connected to server');
  // Check for room code in URL for invite links
  const urlParams = new URLSearchParams(window.location.search);
  const roomCodeFromUrl = urlParams.get('room');
  if (roomCodeFromUrl) {
    document.getElementById('roomCodeInput').value = roomCodeFromUrl.toUpperCase();
    document.getElementById('joinRoomForm').classList.remove('hidden');
  }
});

socket.on('room-created', (data) => {
  if (data.success) {
    saveRoomInfo(data.room.roomCode, currentPlayerName);
    handleRoomState(data.room);
  } else {
    showError(data.error || 'Tạo phòng thất bại');
  }
});

socket.on('join-room-result', (data) => {
  if (data.success) {
    handleRoomState(data.room);
  } else {
    showError(data.error || 'Vào phòng thất bại');
  }
});

socket.on('reconnect-result', (data) => {
  if (data.success) {
    handleRoomState(data.room);
  } else {
    showError(data.error || 'Kết nối lại thất bại');
    showScreen('screen-home');
  }
});

socket.on('player-joined', (room) => {
  handleRoomState(room);
});

socket.on('player-left', (room) => {
  handleRoomState(room);
  showLobbyMessage('Một người chơi đã rời phòng', 'success');
});

socket.on('cards-dealt', (room) => {
  handleRoomState(room);
  showLobbyMessage('Đã chia bài thành công!', 'success');
});

socket.on('back-to-lobby', (room) => {
  handleRoomState(room);
  showLobbyMessage('Đã về sảnh chờ', 'success');
});

socket.on('deal-result', (data) => {
  if (!data.success) {
    showLobbyMessage(data.error, 'error');
  }
});

socket.on('lobby-result', (data) => {
  if (!data.success) {
    showLobbyMessage(data.error, 'error');
  }
});

socket.on('disconnect', () => {
  console.log('Disconnected from server');
});

socket.on('connect_error', (err) => {
  console.error('Connection error:', err);
  showError('Mất kết nối với server. Đang thử kết nối lại...');
});

// Try to reconnect on page load if we have room info in localStorage
window.addEventListener('load', () => {
  const savedRoom = localStorage.getItem('ek_room');
  const savedName = localStorage.getItem('ek_name');
  if (savedRoom && savedName) {
    document.getElementById('playerName').value = savedName;
    document.getElementById('roomCodeInput').value = savedRoom;
    document.getElementById('joinRoomForm').classList.remove('hidden');
  }
});