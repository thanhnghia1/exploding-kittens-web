const socket = io();

let roomState = null;
let playerToken = localStorage.getItem('ek_player_token') || '';
let savedName = localStorage.getItem('ek_name') || '';
let toastTimer;
let ticker;
let selectedCardId = null;
let shownChoiceId = null;

const $ = id => document.getElementById(id);
const makeRequestId = () => window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[char]));

function showScreen(screenId) {
  $('screen-home').classList.toggle('hidden', screenId !== 'screen-home');
  $('screen-room').classList.toggle('hidden', screenId !== 'screen-room');
}

function showToast(message, error = false) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.toggle('toast-error', error);
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 4200);
}

function persistRoom(state, token) {
  const ownSeat = state.seats.find(seat => seat.isMe);
  if (token) {
    playerToken = token;
    localStorage.setItem('ek_player_token', token);
  }
  if (state.roomCode) localStorage.setItem('ek_room', state.roomCode);
  if (ownSeat?.playerName) {
    savedName = ownSeat.playerName;
    localStorage.setItem('ek_name', savedName);
  }
}

function handleRoomState(state, token) {
  if (!state?.roomCode) return;
  roomState = state;
  persistRoom(state, token);
  $('roomCodeDisplay').textContent = state.roomCode;
  $('playerCount').textContent = state.playerCount;
  $('connectedCount').textContent = `${state.connectedCount} đang kết nối`;
  showScreen('screen-room');
  $('lobbyPanel').classList.toggle('hidden', Boolean(state.game));
  $('gamePanel').classList.toggle('hidden', !state.game);
  $('lobbyMessage').classList.add('hidden');

  if (state.game) renderGame(state);
  else renderLobby(state);
}

function renderLobby(state) {
  const occupied = state.seats.filter(seat => seat.playerId);
  $('lobbyPlayers').innerHTML = occupied.map(seat => `
    <div class="lobby-player">
      <span class="lobby-avatar">${seat.isHost ? '👑' : '🐾'}</span>
      <span class="lobby-name">${escapeHTML(seat.playerName)}</span>
      <span class="lobby-badges">${seat.isHost ? 'CHỦ PHÒNG' : ''}${!seat.connected ? ' <span class="offline-text">MẤT KẾT NỐI</span>' : ''}</span>
    </div>`).join('');
  $('lobbyOptions').classList.toggle('hidden', !state.isHost);
  $('comboMode').checked = state.comboMode;
  $('btnStartGame').disabled = !state.canStart;
  $('btnStartGame').textContent = state.canStart ? 'Bắt đầu ván' : 'Cần ít nhất 2 người kết nối';
  const doubleDeck = occupied.filter(seat => seat.connected).length > 5;
  $('deckNotice').textContent = doubleDeck
    ? 'Hai bộ – luật tùy chỉnh: mỗi người 1 Gỡ Bom + 7 lá, tối đa 2 Gỡ Bom dư; thêm N−1 Mèo Nổ.'
    : 'Một bộ cơ bản: mỗi người 1 Gỡ Bom + 7 lá; cấu hình mặc định.';
  $('lobbyMessage').classList.add('hidden');
}

const displayNames = {
  exploding_kitten: 'Mèo Nổ', defuse: 'Gỡ Bom', nope: 'Chặn', attack: 'Tấn Công',
  skip: 'Bỏ Lượt', favor: 'Xin Bài', shuffle: 'Xáo Bài', see_future: 'Xem Tương Lai',
  tacocat: 'Mèo Taco', catermelon: 'Mèo Dưa', hairy_cat: 'Mèo Lông',
  beard_cat: 'Mèo Râu', rainbow_cat: 'Mèo Cầu Vồng'
};

function renderPlayerSeat(seat, own = false) {
  const classes = ['player-seat'];
  if (seat.isCurrentTurn) classes.push('current-turn');
  if (own) classes.push('self-seat');
  const badges = [
    seat.isHost ? '<span class="seat-badge host">Chủ phòng</span>' : '',
    !seat.connected ? '<span class="seat-badge offline">Mất kết nối</span>' : '',
    seat.isEliminated ? '<span class="seat-badge eliminated">Bị loại</span>' : ''
  ].filter(Boolean).join('');
  const cardBacks = !own && !seat.isEliminated
    ? `<div class="opponent-card-backs" aria-label="${seat.cardCount} lá úp">${'<span class="mini-back"></span>'.repeat(Math.min(3, seat.cardCount))}</div>`
    : '';
  return `<div class="${classes.join(' ')}">
    <span class="seat-name">${escapeHTML(seat.playerName)}${own ? ' (Bạn)' : ''}</span>
    <span class="seat-meta">${seat.isEliminated ? 'Đã bị loại' : `${seat.cardCount} lá`}</span>
    ${seat.isCurrentTurn ? '<span class="seat-turn-label">Đang tới lượt</span>' : ''}
    <span class="seat-badges">${badges}</span>${cardBacks}
  </div>`;
}

function renderTable(state) {
  const game = state.game;
  const participants = state.seats.filter(seat => seat.playerId && seat.isParticipant);
  const selfIndex = participants.findIndex(seat => seat.isMe);
  const clockwise = selfIndex >= 0
    ? [...participants.slice(selfIndex + 1), ...participants.slice(0, selfIndex)]
    : participants.filter(seat => !seat.isMe);
  const count = participants.length;
  $('opponentSeats').innerHTML = clockwise.map((seat, index) => {
    const angle = (90 + (360 * (index + 1) / count)) * Math.PI / 180;
    const left = 50 + 42 * Math.cos(angle);
    const top = 50 + 39 * Math.sin(angle);
    return `<div class="seat-position" style="left:${left.toFixed(2)}%;top:${top.toFixed(2)}%">${renderPlayerSeat(seat)}</div>`;
  }).join('');
  const me = participants.find(seat => seat.isMe);
  $('selfSeat').classList.toggle('hidden', !me);
  $('selfSeat').classList.toggle('current-turn', Boolean(me?.isCurrentTurn));
  $('selfSeat').innerHTML = me ? renderPlayerSeat(me, true).replace(/^<div class="[^"]*">/, '').replace(/<\/div>$/, '') : '';
  $('drawCount').textContent = `${game.drawPileCount} lá`;
  const top = game.discardPileTop;
  $('discardPile').innerHTML = top
    ? `<span class="discard-card-icon">${escapeHTML(top.icon)}</span><span class="discard-card-name">${escapeHTML(top.name)}</span>`
    : '<span class="discard-placeholder">Bài<br>bỏ</span>';
  $('lastAction').textContent = game.lastAction?.text || game.deckNotice;

  const active = state.seats.find(seat => seat.isCurrentTurn);
  const activeText = active ? (active.isMe ? 'Đến lượt bạn' : `Đang tới lượt ${active.playerName}`) : 'Đang chờ lượt';
  $('turnStatus').textContent = game.winner
    ? `Ván kết thúc · ${game.winnerName} chiến thắng!`
    : `${activeText}${game.turnsRemaining > 1 ? ` · còn ${game.turnsRemaining} lượt` : ''}`;
  $('turnHint').textContent = game.winner
    ? `${game.winnerName} là người sống sót cuối cùng.`
    : !game.isParticipant
      ? 'Bạn không tham gia ván này; đang xem bàn.'
    : active?.isMe
      ? `Bạn còn ${game.turnsRemaining} lượt · có thể đánh bài hoặc rút 1 lá.`
      : active ? `Đang chờ ${active.playerName} hoàn thành ${game.turnsRemaining} lượt.` : 'Đang chờ lượt...';
  $('gameModeLabel').textContent = `${state.comboMode ? 'Combo đặc biệt bật' : 'Combo đặc biệt tắt'} · ${participants.length > 5 ? 'Hai bộ – luật tùy chỉnh' : 'Một bộ'}`;
  $('drawButton').disabled = !game.canDraw || Boolean(game.winner);
  $('drawButton').textContent = game.canDraw ? 'Rút bài' : 'Chờ lượt';
  $('drawPile').disabled = !game.canDraw || Boolean(game.winner);
  $('drawPile').setAttribute('aria-label', game.canDraw ? 'Rút lá trên cùng' : 'Chưa đến lượt rút bài');
  $('btnNewGame').classList.toggle('hidden', !(game.winner && state.isHost));
  $('btnBackToLobby').classList.toggle('hidden', !(game.winner && state.isHost));
  $('winnerBanner').classList.toggle('hidden', !game.winner);
  $('winnerBanner').textContent = game.winner ? `🏆 ${game.winnerName} chiến thắng!` : '';
}

function renderCard(card, extraClass = '') {
  return `<div class="card type-${escapeHTML(card.type)} ${extraClass}">
    <span class="card-icon">${escapeHTML(card.icon)}</span>
    <span class="card-name">${escapeHTML(card.name)}</span>
    <span class="card-name-en">${escapeHTML(card.nameEn)}</span>
    <span class="card-desc">${escapeHTML(card.desc)}</span>
  </div>`;
}

function renderHand(state) {
  const game = state.game;
  $('handCount').textContent = `${game.myHand.length} lá`;
  $('myHand').innerHTML = game.myHand.map(card => `
    <button class="card type-${escapeHTML(card.type)}" data-card-id="${escapeHTML(card.id)}" aria-label="${escapeHTML(card.name)}. ${escapeHTML(card.desc)}">
      <span class="card-icon">${escapeHTML(card.icon)}</span>
      <span class="card-name">${escapeHTML(card.name)}</span>
      <span class="card-name-en">${escapeHTML(card.nameEn)}</span>
      <span class="card-desc">${escapeHTML(card.desc)}</span>
    </button>`).join('');
  $('handHint').textContent = game.canPlay
    ? 'Chạm lá để xem và chọn cách đánh'
    : game.winner ? 'Ván chơi đã kết thúc' : 'Bài của bạn chỉ hiển thị trên thiết bị này';
}

function renderReaction(game) {
  const panel = $('reactionPanel');
  const action = game.pendingAction;
  if (!action) {
    panel.classList.add('hidden');
    panel.innerHTML = '';
    return;
  }
  panel.classList.remove('hidden');
  const buttons = action.canRespond
    ? `${action.hasNope ? '<button id="btnNope" class="btn btn-primary">🚫 Chặn (Nope)</button>' : ''}<button id="btnPassNope" class="btn btn-secondary">Bỏ qua</button>`
    : `<span class="reaction-copy">${action.isAlive ? 'Bạn đã bỏ qua; đang chờ phản ứng khác.' : 'Bạn đã bị loại, đang xem bàn.'}</span>`;
  panel.innerHTML = `<span class="reaction-copy">Đang chờ phản ứng: ${escapeHTML(action.text)} <span class="reaction-timer" id="reactionTimer"></span></span>${buttons}`;
  const nope = $('btnNope');
  const pass = $('btnPassNope');
  if (nope) nope.addEventListener('click', () => emitAction('nope', { actionId: action.id }));
  if (pass) pass.addEventListener('click', () => emitAction('pass-nope', { actionId: action.id }));
}

function renderChoice(game) {
  const choices = game.pendingChoices || [];
  const activeChoice = game.pendingAction ? null : choices[0];
  const dialog = $('choiceDialog');
  if (!activeChoice) {
    if (dialog.open) dialog.close();
    shownChoiceId = null;
    return;
  }
  if (shownChoiceId === activeChoice.id && dialog.open) return;
  shownChoiceId = activeChoice.id;
  const content = $('choiceDialogContent');
  if (activeChoice.type === 'defuse') {
    content.innerHTML = `<h2 class="choice-title">💣 Mèo Nổ! Gỡ Bom</h2>
      <p class="choice-copy">Chọn vị trí bí mật để nhét Mèo Nổ lại vào chồng rút.</p>
      <div class="position-options">
        <button id="placeKittenTop" class="btn btn-primary">Đặt trên cùng</button>
        <button id="placeKittenBottom" class="btn btn-secondary">Đặt dưới cùng</button>
      </div>`;
    $('placeKittenTop').addEventListener('click', () => {
      emitAction('defuse-place', { choiceId: activeChoice.id, position: game.drawPileCount });
      dialog.close();
    });
    $('placeKittenBottom').addEventListener('click', () => {
      emitAction('defuse-place', { choiceId: activeChoice.id, position: 0 });
      dialog.close();
    });
  } else if (activeChoice.type === 'favor') {
    content.innerHTML = `<h2 class="choice-title">🤝 Bạn được Xin Bài</h2>
      <p class="choice-copy">Chọn một lá trên tay để đưa cho ${escapeHTML(activeChoice.fromName || 'đối thủ')}.</p>
      <div class="choice-cards">${game.myHand.map(card => `<button class="card choice-card" data-give-card="${escapeHTML(card.id)}" aria-label="Đưa lá ${escapeHTML(card.name)}">
        <span class="card-icon">${escapeHTML(card.icon)}</span><span class="card-name">${escapeHTML(card.name)}</span><span class="card-name-en">${escapeHTML(card.nameEn)}</span>
      </button>`).join('')}</div>`;
    content.querySelectorAll('[data-give-card]').forEach(button => button.addEventListener('click', () => {
      emitAction('favor-give', { choiceId: activeChoice.id, cardId: button.dataset.giveCard });
      dialog.close();
    }));
  } else if (activeChoice.type === 'future') {
    content.innerHTML = `<h2 class="choice-title">🔮 Ba lá tiếp theo</h2>
      <p class="choice-copy">Chỉ bạn nhìn thấy thứ tự này. Đóng để tiếp tục lượt.</p>
      <div class="future-cards">${(activeChoice.cards || []).map(card => renderCard(card, 'future-card')).join('')}</div>
      <button id="dismissFuture" class="btn btn-primary">Đã xem, tiếp tục</button>`;
    $('dismissFuture').addEventListener('click', () => {
      emitAction('dismiss-future', { choiceId: activeChoice.id });
      dialog.close();
    });
  }
  if (!dialog.open) dialog.showModal();
}

function updateReactionTimer() {
  const action = roomState?.game?.pendingAction;
  const output = $('reactionTimer');
  if (!action || !output) return;
  output.textContent = `· ${Math.max(0, Math.ceil((action.expiresAt - Date.now()) / 1000))} giây`;
}

function renderGame(state) {
  renderTable(state);
  renderHand(state);
  renderReaction(state.game);
  renderChoice(state.game);
  clearInterval(ticker);
  ticker = setInterval(updateReactionTimer, 300);
  updateReactionTimer();
}

function emitAction(event, values = {}) {
  socket.emit(event, { ...values, requestId: makeRequestId(), turnId: roomState?.game?.turnId });
}

function openCardDetails(cardId) {
  const game = roomState?.game;
  const card = game?.myHand.find(item => item.id === cardId);
  if (!card) return;
  selectedCardId = cardId;
  const dialog = $('cardDialog');
  const content = $('cardDialogContent');
  const matches = game.myHand.filter(item => item.typeId === card.typeId);
  const catMatches = game.myHand.filter(item => item.type === card.type);
  const modes = [{ value: 'single', label: 'Đánh một lá' }];
  if (card.cat && catMatches.length >= 2) modes.push({ value: 'cat_pair', label: 'Đánh cặp mèo cùng loại · cướp ngẫu nhiên' });
  if (roomState.comboMode && !card.defuse && !card.nope && !card.kitten && matches.length >= 2) modes.push({ value: 'combo_pair', label: 'Đánh combo 2 lá · cướp ngẫu nhiên' });
  if (roomState.comboMode && !card.defuse && !card.nope && !card.kitten && matches.length >= 3) modes.push({ value: 'combo_triple', label: 'Đánh combo 3 lá · gọi tên lá' });
  const opponents = roomState.seats.filter(seat => seat.playerId && !seat.isMe && !seat.isEliminated && seat.cardCount > 0);
  const targetOptions = opponents.map(seat => `<option value="${escapeHTML(seat.playerId)}">${escapeHTML(seat.playerName)} (${seat.cardCount} lá)</option>`).join('');
  const cardTypeOptions = Object.entries(displayNames).map(([type, name]) => `<option value="${escapeHTML(type === 'exploding_kitten' ? 'ek' : type === 'see_future' ? 'see_future' : type)}">${escapeHTML(name)}</option>`).join('');
  const cannotPlay = !game.canPlay || card.defuse || card.nope || card.kitten;
  content.innerHTML = `<div class="card-detail">
    <div class="detail-icon">${escapeHTML(card.icon)}</div>
    <h2 class="detail-name">${escapeHTML(card.name)}</h2>
    <div class="detail-en">${escapeHTML(card.nameEn)}</div>
    <p class="detail-desc">${escapeHTML(card.desc)}</p>
    ${cannotPlay ? `<p class="detail-note">${card.nope ? 'Dùng Chặn khi có hành động đang chờ.' : card.defuse ? 'Gỡ Bom chỉ tự dùng khi bạn rút trúng Mèo Nổ.' : card.kitten ? 'Mèo Nổ chỉ xuất hiện khi rút bài.' : 'Chưa đến lượt của bạn.'}</p>` : ''}
    <div class="detail-controls">
      ${!cannotPlay ? `<label for="playMode">Cách đánh<select id="playMode">${modes.map(mode => `<option value="${mode.value}">${mode.label}</option>`).join('')}</select></label>` : ''}
      ${!cannotPlay && modes[0].value ? '<div id="targetFields"></div>' : ''}
      ${!cannotPlay ? '<button id="confirmPlay" class="btn btn-primary">Đánh bài</button>' : ''}
    </div>
  </div>`;
  if (!cannotPlay) {
    const targetFields = $('targetFields');
    const renderTargetFields = () => {
      const mode = $('playMode').value;
      const needsTarget = mode === 'cat_pair' || mode === 'combo_pair' || mode === 'combo_triple' || (mode === 'single' && card.type === 'favor');
      targetFields.innerHTML = `${needsTarget ? `<label for="targetPlayer">Đối thủ<select id="targetPlayer">${targetOptions}</select></label>` : ''}
        ${mode === 'combo_triple' ? `<label for="targetCardType">Loại lá cần lấy<select id="targetCardType">${cardTypeOptions}</select></label>` : ''}`;
      $('confirmPlay').disabled = (needsTarget && !opponents.length);
    };
    $('playMode').addEventListener('change', renderTargetFields);
    renderTargetFields();
    $('confirmPlay').addEventListener('click', () => {
      const mode = $('playMode').value;
      const needsTarget = mode === 'cat_pair' || mode === 'combo_pair' || mode === 'combo_triple' || (mode === 'single' && card.type === 'favor');
      emitAction('play-card', {
        cardId,
        mode,
        targetId: needsTarget ? $('targetPlayer')?.value : undefined,
        targetTypeId: mode === 'combo_triple' ? $('targetCardType').value : undefined
      });
      dialog.close();
    });
  }
  if (!dialog.open) dialog.showModal();
}

$('btnCreateRoom').addEventListener('click', () => {
  const playerName = $('playerName').value.trim();
  if (!playerName) return showToast('Vui lòng nhập tên hiển thị.', true);
  savedName = playerName;
  socket.emit('create-room', { playerName });
});

$('btnJoinRoom').addEventListener('click', () => {
  $('joinRoomForm').classList.toggle('hidden');
  $('roomCodeInput').focus();
});

$('btnConfirmJoin').addEventListener('click', () => {
  const playerName = $('playerName').value.trim();
  const roomCode = $('roomCodeInput').value.trim().toUpperCase();
  if (!playerName) return showToast('Vui lòng nhập tên hiển thị.', true);
  if (!roomCode) return showToast('Vui lòng nhập mã phòng.', true);
  savedName = playerName;
  localStorage.setItem('ek_name', playerName);
  socket.emit('join-room', { roomCode, playerName });
});

$('roomCodeInput').addEventListener('keydown', event => {
  if (event.key === 'Enter') $('btnConfirmJoin').click();
});
$('btnCopyLink').addEventListener('click', async () => {
  if (!roomState?.roomCode) return;
  const url = new URL(window.location.href);
  url.searchParams.set('room', roomState.roomCode);
  try {
    await navigator.clipboard.writeText(url.toString());
    showToast('Đã sao chép link mời!');
  } catch {
    showToast(`Link mời: ${url.toString()}`);
  }
});
$('comboMode').addEventListener('change', () => socket.emit('lobby-options', { comboMode: $('comboMode').checked }));
$('btnStartGame').addEventListener('click', () => socket.emit('start-game'));
$('btnLeaveRoom').addEventListener('click', () => socket.emit('leave-room'));
$('drawButton').addEventListener('click', () => emitAction('draw-card'));
$('drawPile').addEventListener('click', () => emitAction('draw-card'));
$('myHand').addEventListener('click', event => {
  const card = event.target.closest('[data-card-id]');
  if (card) openCardDetails(card.dataset.cardId);
});
$('btnNewGame').addEventListener('click', () => socket.emit('new-game'));
$('btnBackToLobby').addEventListener('click', () => socket.emit('back-to-lobby'));

socket.on('connect', () => {
  const urlRoom = new URLSearchParams(window.location.search).get('room')?.toUpperCase();
  const savedRoom = localStorage.getItem('ek_room');
  playerToken = localStorage.getItem('ek_player_token') || '';
  if (urlRoom) {
    $('roomCodeInput').value = urlRoom;
    $('joinRoomForm').classList.remove('hidden');
  }
  if (playerToken && savedRoom && (!urlRoom || urlRoom === savedRoom)) {
    socket.emit('reconnect-room', { roomCode: savedRoom, playerToken });
  }
});

socket.on('room-created', result => {
  if (result.success) handleRoomState(result.room, result.playerToken);
  else showToast(result.error || 'Tạo phòng thất bại.', true);
});
socket.on('join-room-result', result => {
  if (result.success) handleRoomState(result.room, result.playerToken);
  else showToast(result.error || 'Vào phòng thất bại.', true);
});
socket.on('reconnect-result', result => {
  if (result.success) handleRoomState(result.room, result.playerToken);
  else {
    localStorage.removeItem('ek_room');
    localStorage.removeItem('ek_player_token');
    playerToken = '';
    showToast(result.error || 'Không thể khôi phục phòng.', true);
  }
});
socket.on('room-state', state => handleRoomState(state));
socket.on('lobby-result', result => {
  if (!result.success) showToast(result.error || 'Không thể thực hiện thao tác.', true);
});
socket.on('action-result', result => {
  if (!result.success) showToast(result.error || 'Hành động không hợp lệ.', true);
});
socket.on('leave-room-result', result => {
  if (!result.success) return;
  roomState = null;
  playerToken = '';
  localStorage.removeItem('ek_room');
  localStorage.removeItem('ek_player_token');
  showScreen('screen-home');
});
socket.on('disconnect', () => {
  $('turnStatus').textContent = 'Mất kết nối · đang thử kết nối lại...';
});
socket.on('connect_error', () => showToast('Mất kết nối với máy chủ. Đang thử kết nối lại...', true));

window.addEventListener('load', () => {
  $('playerName').value = savedName;
  const inviteRoom = new URLSearchParams(window.location.search).get('room');
  if (inviteRoom) {
    $('roomCodeInput').value = inviteRoom.toUpperCase();
    $('joinRoomForm').classList.remove('hidden');
  }
});
