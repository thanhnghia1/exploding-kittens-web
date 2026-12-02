const crypto = require('crypto');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});
const rooms = new Map();

app.use(express.static(path.join(__dirname, 'public')));

const CARD_TYPES = {
  exploding_kitten: { id: 'ek', name: 'Mèo Nổ', nameEn: 'Exploding Kitten', desc: 'Rút trúng sẽ bị loại, trừ khi bạn có Gỡ Bom.', icon: '💣', count: 4, kitten: true },
  defuse: { id: 'defuse', name: 'Gỡ Bom', nameEn: 'Defuse', desc: 'Dùng khi rút Mèo Nổ để bí mật đặt bom lại vào chồng rút.', icon: '🧯', count: 6, defuse: true },
  nope: { id: 'nope', name: 'Chặn', nameEn: 'Nope', desc: 'Chặn một hành động hoặc combo trong cửa sổ phản ứng.', icon: '🚫', count: 5, nope: true },
  attack: { id: 'attack', name: 'Tấn Công', nameEn: 'Attack', desc: 'Kết thúc lượt. Người kế tiếp phải đi thêm 2 lượt.', icon: '⚔️', count: 4, action: true },
  skip: { id: 'skip', name: 'Bỏ Lượt', nameEn: 'Skip', desc: 'Kết thúc một lượt mà không cần rút bài.', icon: '⏭️', count: 4, action: true },
  favor: { id: 'favor', name: 'Xin Bài', nameEn: 'Favor', desc: 'Chọn đối thủ; họ tự chọn một lá để đưa cho bạn.', icon: '🤝', count: 4, action: true },
  shuffle: { id: 'shuffle', name: 'Xáo Bài', nameEn: 'Shuffle', desc: 'Xáo trộn chồng rút.', icon: '🔀', count: 4, action: true },
  see_future: { id: 'see_future', name: 'Xem Tương Lai', nameEn: 'See the Future', desc: 'Bí mật xem tối đa 3 lá trên cùng chồng rút.', icon: '🔮', count: 5, action: true },
  tacocat: { id: 'tacocat', name: 'Mèo Taco', nameEn: 'TacoCat', desc: 'Một lá không có tác dụng. Cặp cùng loại cướp ngẫu nhiên 1 lá.', icon: '🌮', count: 4, cat: true },
  catermelon: { id: 'catermelon', name: 'Mèo Dưa', nameEn: 'Cattermelon', desc: 'Một lá không có tác dụng. Cặp cùng loại cướp ngẫu nhiên 1 lá.', icon: '🍉', count: 4, cat: true },
  hairy_cat: { id: 'hairy_cat', name: 'Mèo Lông', nameEn: 'Hairy Cat', desc: 'Một lá không có tác dụng. Cặp cùng loại cướp ngẫu nhiên 1 lá.', icon: '🐈', count: 4, cat: true },
  beard_cat: { id: 'beard_cat', name: 'Mèo Râu', nameEn: 'Beard Cat', desc: 'Một lá không có tác dụng. Cặp cùng loại cướp ngẫu nhiên 1 lá.', icon: '🧔', count: 4, cat: true },
  rainbow_cat: { id: 'rainbow_cat', name: 'Mèo Cầu Vồng', nameEn: 'Rainbow-Ralphing Cat', desc: 'Một lá không có tác dụng. Cặp cùng loại cướp ngẫu nhiên 1 lá.', icon: '🌈', count: 4, cat: true }
};
const randomId = () => crypto.randomBytes(16).toString('hex');

function createDeck(copy = 1) {
  const deck = [];
  for (const [type, def] of Object.entries(CARD_TYPES)) {
    for (let index = 0; index < def.count; index++) {
      deck.push({
        id: `${def.id}_${copy}_${index}`,
        type,
        typeId: def.id,
        name: def.name,
        nameEn: def.nameEn,
        desc: def.desc,
        icon: def.icon,
        kitten: Boolean(def.kitten),
        defuse: Boolean(def.defuse),
        nope: Boolean(def.nope),
        action: Boolean(def.action),
        cat: Boolean(def.cat)
      });
    }
  }
  return deck;
}

function shuffle(deck) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function startGame(room) {
  const participants = room.seats.filter(seat => seat.playerId && seat.connected);
  if (participants.length < 2) throw new Error('Cần ít nhất 2 người đang kết nối để bắt đầu.');

  const playerIds = participants.map(seat => seat.playerId);
  room.processedRequests = new Set();
  const doubleDeck = playerIds.length > 5;
  const deck = [...createDeck(1), ...(doubleDeck ? createDeck(2) : [])];
  const kittens = shuffle(deck.filter(card => card.kitten));
  const defuses = shuffle(deck.filter(card => card.defuse));
  const cards = shuffle(deck.filter(card => !card.kitten && !card.defuse));
  const hands = Object.fromEntries(playerIds.map(id => [id, [defuses.pop()]]));

  for (const playerId of playerIds) {
    for (let i = 0; i < 7; i++) hands[playerId].push(cards.pop());
  }

  const spareDefuses = playerIds.length <= 5
    ? (playerIds.length === 5 ? 1 : 2)
    : Math.min(2, defuses.length);
  cards.push(...defuses.splice(0, spareDefuses));
  const kittenCount = playerIds.length - 1;
  cards.push(...kittens.slice(0, kittenCount));
  if (doubleDeck && playerIds.length === 10 && kittenCount > kittens.length) {
    cards.push({ ...kittens[0], id: 'ek_extra_10' });
  }

  const startAt = Math.floor(Math.random() * playerIds.length);
  const turnOrder = [...playerIds.slice(startAt), ...playerIds.slice(0, startAt)];
  room.gamePhase = 'playing';
  room.gameState = {
    hands,
    drawPile: shuffle(cards),
    discardPile: [],
    turnOrder,
    currentTurnIndex: 0,
    turnsRemaining: 1,
    attackDebt: false,
    turnId: 1,
    playersAlive: [...playerIds],
    playersEliminated: [],
    winner: null,
    pendingAction: null,
    pendingChoices: {},
    lastAction: null,
    deckNotice: doubleDeck ? 'Hai bộ – luật tùy chỉnh. 1 Gỡ Bom + 7 lá/người; tối đa 2 Gỡ Bom dư; thêm N−1 Mèo Nổ.' : 'Một bộ cơ bản. Cấu hình chia bài mặc định.'
  };
}

function getSeat(room, playerId) {
  return room.seats.find(seat => seat.playerId === playerId);
}

function playerName(room, playerId) {
  return getSeat(room, playerId)?.playerName || 'Người chơi';
}

function alive(room, playerId) {
  return room.gameState?.playersAlive.includes(playerId);
}

function getPlayerState(room, playerId) {
  const game = room.gameState;
  const myHand = game?.hands[playerId] || [];
  const seats = room.seats.map(seat => {
    const isMe = seat.playerId === playerId;
    const isParticipant = Boolean(!game || (seat.playerId && game.turnOrder.includes(seat.playerId)));
    const isAlive = !game || !isParticipant || game.playersAlive.includes(seat.playerId);
    return {
      playerId: seat.playerId,
      playerName: seat.playerName,
      connected: Boolean(seat.connected),
      isMe,
      isHost: seat.playerId === room.host,
      isParticipant,
      cardCount: isParticipant ? (game?.hands[seat.playerId]?.length || 0) : 0,
      isEliminated: Boolean(game && isParticipant && seat.playerId && !isAlive),
      isCurrentTurn: Boolean(game && room.gamePhase === 'playing' && isParticipant && isAlive && game.turnOrder[game.currentTurnIndex] === seat.playerId)
    };
  });
  const isMyTurn = Boolean(game && room.gamePhase === 'playing' && alive(room, playerId) && game.turnOrder[game.currentTurnIndex] === playerId);
  const ownChoice = game ? Object.values(game.pendingChoices)
    .filter(choice => choice.type === 'favor' ? choice.targetId === playerId : choice.playerId === playerId)
    .map(choice => ({ ...choice, fromName: choice.type === 'favor' ? playerName(room, choice.playerId) : undefined })) : [];
  const waitingForAction = Boolean(game?.pendingAction);
  const blockingChoice = ownChoice.some(choice => choice.type === 'defuse' || choice.type === 'future');
  const pendingAction = game?.pendingAction;
  const state = {
    roomCode: room.code,
    host: room.host,
    seats,
    playerSeat: room.seats.findIndex(seat => seat.playerId === playerId),
    isHost: room.host === playerId,
    gamePhase: room.gamePhase,
    playerCount: room.seats.filter(seat => seat.playerId).length,
    connectedCount: room.seats.filter(seat => seat.playerId && seat.connected).length,
    canStart: room.gamePhase === 'lobby' && room.host === playerId && room.seats.filter(seat => seat.playerId && seat.connected).length >= 2,
    comboMode: room.comboMode,
    game: game ? {
      myHand,
      drawPileCount: game.drawPile.length,
      discardPileTop: game.discardPile[game.discardPile.length - 1] || null,
      isMyTurn,
      isParticipant: game.turnOrder.includes(playerId),
      canPlay: isMyTurn && !waitingForAction && !blockingChoice,
      canDraw: isMyTurn && !waitingForAction && !blockingChoice,
      turnsRemaining: game.turnsRemaining,
      turnId: game.turnId,
      playersAlive: game.playersAlive,
      playersEliminated: game.playersEliminated,
      winner: game.winner,
      winnerName: game.winner ? playerName(room, game.winner) : null,
      deckNotice: game.deckNotice,
      lastAction: game.lastAction,
      pendingAction: pendingAction ? {
        id: pendingAction.id,
        type: pendingAction.type,
        text: pendingAction.text,
        expiresAt: pendingAction.expiresAt,
        isAlive: game.playersAlive.includes(playerId),
        canRespond: Boolean(game.playersAlive.includes(playerId) && !pendingAction.passedPlayers.includes(playerId)),
        hasNope: Boolean(myHand.some(card => card.nope))
      } : null,
      pendingChoices: ownChoice.map(choice => {
        const { playerId: actorId, targetId, timeoutAt, cardIds, timer, ...privateChoice } = choice;
        const visibleCards = cardIds
          ? cardIds.map(id => game.drawPile.find(card => card.id === id)).filter(Boolean)
          : undefined;
        return { ...privateChoice, id: choice.id, timeoutAt, cards: visibleCards };
      })
    } : null
  };
  return state;
}

function broadcastRoom(room, event = 'room-state') {
  for (const seat of room.seats) {
    if (seat.playerId && seat.connected && seat.socketId) {
      io.to(seat.socketId).emit(event, getPlayerState(room, seat.playerId));
    }
  }
}

function setLastAction(room, type, text, playerId, targetId) {
  room.gameState.lastAction = {
    type,
    text,
    playerName: playerName(room, playerId),
    targetName: targetId ? playerName(room, targetId) : null
  };
}

function nextAliveIndex(game, fromIndex) {
  for (let offset = 1; offset <= game.turnOrder.length; offset++) {
    const index = (fromIndex + offset) % game.turnOrder.length;
    if (game.playersAlive.includes(game.turnOrder[index])) return index;
  }
  return fromIndex;
}

function finishTurn(room) {
  const game = room.gameState;
  game.turnsRemaining--;
  if (game.turnsRemaining > 0) {
    game.turnId++;
    broadcastRoom(room);
    return;
  }
  game.currentTurnIndex = nextAliveIndex(game, game.currentTurnIndex);
  game.turnsRemaining = 1;
  game.attackDebt = false;
  game.turnId++;
  broadcastRoom(room);
}

function moveTurnToNext(room, turns, attackDebt = false) {
  const game = room.gameState;
  game.currentTurnIndex = nextAliveIndex(game, game.currentTurnIndex);
  game.turnsRemaining = turns;
  game.attackDebt = attackDebt;
  game.turnId++;
  broadcastRoom(room);
}

function finishGameIfNeeded(room) {
  const game = room.gameState;
  if (game.playersAlive.length <= 1) {
    game.winner = game.playersAlive[0] || null;
    room.gamePhase = 'ended';
    for (const choice of Object.values(game.pendingChoices)) clearTimeout(choice.timer);
    game.pendingChoices = {};
    game.pendingAction = null;
    return true;
  }
  return false;
}

function scheduleChoiceTimeout(room, choiceId) {
  const game = room.gameState;
  const choice = game.pendingChoices[choiceId];
  if (!choice) return;
  choice.timeoutAt = Date.now() + 60000;
  choice.timer = setTimeout(() => {
    if (room.gameState !== game || !game.pendingChoices[choiceId]) return;
    const current = game.pendingChoices[choiceId];
    if (current.type === 'favor') {
      const hand = game.hands[current.playerId] || [];
      const targetHand = game.hands[current.targetId] || [];
      if (targetHand.length) giveFavor(room, current, targetHand[Math.floor(Math.random() * targetHand.length)].id);
      else delete game.pendingChoices[choiceId];
    } else if (current.type === 'defuse') {
      resolveDefuse(room, current.playerId, 0, choiceId);
    } else {
      delete game.pendingChoices[choiceId];
    }
    broadcastRoom(room);
  }, 60000);
}

function giveFavor(room, choice, cardId) {
  const game = room.gameState;
  const fromHand = game.hands[choice.playerId] || [];
  const targetHand = game.hands[choice.targetId] || [];
  const index = targetHand.findIndex(card => card.id === cardId);
  if (index < 0) return false;
  fromHand.push(targetHand.splice(index, 1)[0]);
  clearTimeout(choice.timer);
  delete game.pendingChoices[choice.id];
  setLastAction(room, 'favor', `${playerName(room, choice.targetId)} đã đưa 1 lá bài.`, choice.playerId, choice.targetId);
  return true;
}

function resolveDefuse(room, playerId, position, choiceId) {
  const game = room.gameState;
  const choice = game.pendingChoices[choiceId];
  if (!choice || choice.type !== 'defuse') return false;
  const hand = game.hands[playerId];
  const defuseIndex = hand.findIndex(card => card.id === choice.defuseId);
  if (defuseIndex < 0) return false;
  const defuseCard = hand.splice(defuseIndex, 1)[0];
  game.discardPile.push(defuseCard);
  const safePosition = Math.max(0, Math.min(Number(position) || 0, game.drawPile.length));
  game.drawPile.splice(safePosition, 0, choice.kitten);
  clearTimeout(choice.timer);
  delete game.pendingChoices[choiceId];
  setLastAction(room, 'defuse', 'Một người chơi đã gỡ bom.', playerId);
  finishTurn(room);
  return true;
}

function eliminatePlayer(room, playerId, kitten) {
  const game = room.gameState;
  game.playersAlive = game.playersAlive.filter(id => id !== playerId);
  game.playersEliminated.push(playerId);
  game.discardPile.push(kitten, ...(game.hands[playerId] || []));
  game.hands[playerId] = [];
  for (const choice of Object.values(game.pendingChoices)) {
    if (choice.playerId === playerId || choice.targetId === playerId) {
      clearTimeout(choice.timer);
      delete game.pendingChoices[choice.id];
    }
  }
  setLastAction(room, 'eliminated', `${playerName(room, playerId)} rút trúng Mèo Nổ và bị loại.`, playerId);
  if (!finishGameIfNeeded(room)) {
    game.currentTurnIndex = nextAliveIndex(game, game.currentTurnIndex);
    game.turnsRemaining = 1;
    game.attackDebt = false;
    game.turnId++;
    broadcastRoom(room);
  } else broadcastRoom(room);
}

function drawCard(room, playerId) {
  const game = room.gameState;
  if (!game.drawPile.length) return { error: 'Chồng rút đã hết bài.' };
  const card = game.drawPile.pop();
  if (card.kitten) {
    setLastAction(room, 'kitten', 'Một người chơi đã rút trúng Mèo Nổ!', playerId);
    const defuse = game.hands[playerId].find(item => item.defuse);
    if (!defuse) {
      eliminatePlayer(room, playerId, card);
      return { success: true };
    }
    const choice = { id: randomId(), type: 'defuse', playerId, defuseId: defuse.id, kitten: card };
    game.pendingChoices[choice.id] = choice;
    scheduleChoiceTimeout(room, choice.id);
    broadcastRoom(room);
    return { success: true };
  }
  game.hands[playerId].push(card);
  setLastAction(room, 'draw', `${playerName(room, playerId)} đã rút 1 lá.`, playerId);
  finishTurn(room);
  return { success: true };
}

function applyAction(room, action) {
  const game = room.gameState;
  const playerId = action.playerId;
  const hand = game.hands[playerId];
  const targetId = action.targetId;
  if (action.type === 'attack') {
    setLastAction(room, 'attack', `${playerName(room, playerId)} dùng Tấn Công.`, playerId);
    moveTurnToNext(room, game.attackDebt ? game.turnsRemaining + 2 : 2, true);
  } else if (action.type === 'skip') {
    setLastAction(room, 'skip', `${playerName(room, playerId)} bỏ một lượt.`, playerId);
    finishTurn(room);
  } else if (action.type === 'favor') {
    const choice = { id: randomId(), type: 'favor', playerId, targetId };
    game.pendingChoices[choice.id] = choice;
    scheduleChoiceTimeout(room, choice.id);
    setLastAction(room, 'favor', `${playerName(room, playerId)} xin bài từ ${playerName(room, targetId)}.`, playerId, targetId);
    broadcastRoom(room);
  } else if (action.type === 'shuffle') {
    shuffle(game.drawPile);
    setLastAction(room, 'shuffle', `${playerName(room, playerId)} đã xáo chồng rút.`, playerId);
    broadcastRoom(room);
  } else if (action.type === 'see_future') {
    const count = Math.min(3, game.drawPile.length);
    const cardIds = game.drawPile.slice(-count).reverse().map(card => card.id);
    const choice = { id: randomId(), type: 'future', playerId, cardIds };
    game.pendingChoices[choice.id] = choice;
    scheduleChoiceTimeout(room, choice.id);
    setLastAction(room, 'see_future', `${playerName(room, playerId)} xem các lá bài tương lai.`, playerId);
    broadcastRoom(room);
  } else if (action.type === 'steal_random' || action.type === 'steal_named') {
    const targetHand = game.hands[targetId];
    let stolen;
    if (action.type === 'steal_named') {
      const index = targetHand.findIndex(card => card.typeId === action.targetTypeId);
      if (index >= 0) stolen = targetHand.splice(index, 1)[0];
      setLastAction(room, 'combo', `${playerName(room, playerId)} dùng combo ba lá${stolen ? ' và nhận được 1 lá.' : '; đối thủ không có loại lá đó.'}`, playerId, targetId);
    } else if (targetHand.length) {
      stolen = targetHand.splice(Math.floor(Math.random() * targetHand.length), 1)[0];
      setLastAction(room, 'combo', `${playerName(room, playerId)} cướp ngẫu nhiên 1 lá từ ${playerName(room, targetId)}.`, playerId, targetId);
    } else {
      setLastAction(room, 'combo', `${playerName(room, playerId)} không cướp được lá nào.`, playerId, targetId);
    }
    if (stolen) hand.push(stolen);
    broadcastRoom(room);
  } else if (action.type === 'cat_pair') {
    const targetHand = game.hands[targetId];
    if (targetHand.length) hand.push(targetHand.splice(Math.floor(Math.random() * targetHand.length), 1)[0]);
    setLastAction(room, 'cat_pair', `${playerName(room, playerId)} dùng cặp mèo${targetHand.length >= 0 ? ` lên ${playerName(room, targetId)}` : ''}.`, playerId, targetId);
    broadcastRoom(room);
  } else {
    setLastAction(room, 'card', `${playerName(room, playerId)} đánh 1 lá mèo.`, playerId);
    broadcastRoom(room);
  }
}

function resolvePendingAction(room) {
  const game = room.gameState;
  const action = game?.pendingAction;
  if (!action) return;
  clearTimeout(action.timer);
  game.pendingAction = null;
  if (action.nopeCount % 2 === 1) {
    setLastAction(room, 'nope_cancelled', `${action.text} đã bị chặn.`, action.playerId);
    broadcastRoom(room);
    return;
  }
  applyAction(room, action);
}

function beginPendingAction(room, action) {
  const game = room.gameState;
  action.id = randomId();
  action.nopeCount = 0;
  action.passedPlayers = [];
  action.expiresAt = Date.now() + 5000;
  game.pendingAction = action;
  action.timer = setTimeout(() => {
    if (room.gameState?.pendingAction?.id === action.id) resolvePendingAction(room);
  }, 5000);
  broadcastRoom(room);
}

function removeFromHand(game, playerId, cardIds) {
  const hand = game.hands[playerId];
  const cards = [];
  for (const id of cardIds) {
    const index = hand.findIndex(card => card.id === id);
    if (index < 0) return null;
    cards.push(hand[index]);
  }
  for (const card of cards) hand.splice(hand.findIndex(item => item.id === card.id), 1);
  game.discardPile.push(...cards);
  return cards;
}

function playCard(room, playerId, data) {
  const game = room.gameState;
  if (!game || room.gamePhase !== 'playing') return { error: 'Ván chơi chưa bắt đầu.' };
  if (!alive(room, playerId) || game.turnOrder[game.currentTurnIndex] !== playerId) return { error: 'Chưa đến lượt của bạn.' };
  if (data.turnId !== game.turnId) return { error: 'Lượt đã thay đổi. Hãy cập nhật bàn chơi.' };
  if (game.pendingAction || Object.values(game.pendingChoices).some(choice => choice.playerId === playerId && (choice.type === 'defuse' || choice.type === 'future'))) return { error: 'Hãy hoàn tất hành động đang chờ trước.' };

  const hand = game.hands[playerId];
  const card = hand.find(item => item.id === data.cardId);
  if (!card || card.kitten || card.defuse || card.nope) return { error: 'Lá bài không hợp lệ cho hành động này.' };
  const mode = data.mode || 'single';
  const matching = hand.filter(item => item.typeId === card.typeId);
  let action;
  let removeIds;

  if (mode === 'cat_pair') {
    if (!card.cat || hand.filter(item => item.type === card.type).length < 2) return { error: 'Cần 2 lá mèo cùng loại.' };
    action = { type: 'cat_pair', targetId: data.targetId };
    removeIds = hand.filter(item => item.type === card.type).slice(0, 2).map(item => item.id);
  } else if (mode === 'combo_pair' || mode === 'combo_triple') {
    if (!room.comboMode) return { error: 'Combo đặc biệt đang tắt.' };
    const amount = mode === 'combo_pair' ? 2 : 3;
    if (matching.length < amount) return { error: `Cần ${amount} lá cùng tên để đánh combo.` };
    action = { type: mode === 'combo_pair' ? 'steal_random' : 'steal_named', targetId: data.targetId, targetTypeId: data.targetTypeId };
    removeIds = matching.slice(0, amount).map(item => item.id);
  } else if (mode === 'single') {
    if (card.type === 'favor' || card.type === 'tacocat' || card.type === 'catermelon' || card.type === 'hairy_cat' || card.type === 'beard_cat' || card.type === 'rainbow_cat') {
      if (card.type === 'favor') {
        if (!validTarget(room, playerId, data.targetId)) return { error: 'Chọn một đối thủ còn bài.' };
        action = { type: 'favor', targetId: data.targetId };
      } else {
        action = { type: 'card' };
      }
    } else {
      action = { type: card.type };
    }
    removeIds = [card.id];
  } else {
    return { error: 'Kiểu đánh bài không hợp lệ.' };
  }

  if (['cat_pair', 'steal_random', 'steal_named'].includes(action.type) && !validTarget(room, playerId, data.targetId)) {
    return { error: 'Chọn một đối thủ còn bài.' };
  }
  if (action.type === 'steal_named' && !Object.values(CARD_TYPES).some(def => def.id === data.targetTypeId)) {
    return { error: 'Loại lá được chọn không hợp lệ.' };
  }
  const cards = removeFromHand(game, playerId, removeIds);
  if (!cards) return { error: 'Bài đã thay đổi. Hãy thử lại.' };
  if (action.type === 'attack' || action.type === 'skip' || action.type === 'favor' || action.type === 'shuffle' || action.type === 'see_future' || action.type === 'cat_pair' || action.type === 'steal_random' || action.type === 'steal_named') {
    const typeLabel = action.type === 'steal_random' || action.type === 'steal_named' ? 'Combo đặc biệt' : cards[0].name;
    beginPendingAction(room, {
      ...action,
      playerId,
      text: `${playerName(room, playerId)} đánh ${typeLabel}`,
      targetName: action.targetId ? playerName(room, action.targetId) : null
    });
  } else {
    applyAction(room, { ...action, playerId });
  }
  return { success: true };
}

function validTarget(room, playerId, targetId) {
  return Boolean(targetId && targetId !== playerId && alive(room, targetId) && (room.gameState.hands[targetId] || []).length > 0);
}

function sendResult(socket, event, requestId, result) {
  socket.emit(event, { requestId, success: !result.error, error: result.error });
}

io.on('connection', socket => {
  let currentRoom = null;
  let currentPlayerId = null;

  const replyWithRoom = (event, success, room, playerId, token) => {
    socket.emit(event, { success, room: getPlayerState(room, playerId), playerToken: token });
  };
  const claimRequest = (room, requestId) => {
    if (!room || typeof requestId !== 'string' || !requestId) return true;
    room.processedRequests ||= new Set();
    const key = `${currentPlayerId}:${requestId}`;
    if (room.processedRequests.has(key)) return false;
    room.processedRequests.add(key);
    if (room.processedRequests.size > 2000) {
      room.processedRequests.delete(room.processedRequests.values().next().value);
    }
    return true;
  };

  const connectSeat = (room, seat, event, successEvent) => {
    if (seat.socketId && seat.socketId !== socket.id) {
      io.sockets.sockets.get(seat.socketId)?.leave(room.code);
    }
    seat.connected = true;
    seat.socketId = socket.id;
    currentRoom = room.code;
    currentPlayerId = seat.playerId;
    socket.join(room.code);
    replyWithRoom(event, true, room, seat.playerId, seat.playerToken);
    broadcastRoom(room, successEvent || 'room-state');
  };

  socket.on('create-room', data => {
    const playerName = String(data?.playerName || '').trim().slice(0, 20);
    if (!playerName) return socket.emit('room-created', { success: false, error: 'Vui lòng nhập tên hiển thị.' });
    let code;
    do {
      code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
    } while (rooms.has(code));
    const playerId = randomId();
    const seat = { playerId, playerName, playerToken: randomId(), connected: true, socketId: socket.id };
    const room = {
      code,
      host: playerId,
      seats: Array.from({ length: 10 }, (_, index) => index === 0 ? seat : { playerId: null, playerName: '', connected: false }),
      gamePhase: 'lobby',
      gameState: null,
      comboMode: false,
      processedRequests: new Set()
    };
    rooms.set(code, room);
    currentRoom = code;
    currentPlayerId = playerId;
    socket.join(code);
    replyWithRoom('room-created', true, room, playerId, seat.playerToken);
  });

  socket.on('join-room', data => {
    const code = String(data?.roomCode || '').trim().toUpperCase();
    const playerName = String(data?.playerName || '').trim().slice(0, 20);
    const room = rooms.get(code);
    if (!playerName) return socket.emit('join-room-result', { success: false, error: 'Vui lòng nhập tên hiển thị.' });
    if (!room) return socket.emit('join-room-result', { success: false, error: 'Phòng không tồn tại.' });
    if (data?.playerToken) {
      const existing = room.seats.find(seat => seat.playerToken === data.playerToken);
      if (existing) return connectSeat(room, existing, 'join-room-result');
    }
    if (room.gamePhase !== 'lobby') return socket.emit('join-room-result', { success: false, error: 'Ván đang diễn ra. Chỉ người chơi có link kết nối lại mới vào được.' });
    const seat = room.seats.find(item => !item.playerId);
    if (!seat) return socket.emit('join-room-result', { success: false, error: 'Phòng đã đầy (10/10).' });
    seat.playerId = randomId();
    seat.playerName = playerName;
    seat.playerToken = randomId();
    seat.connected = true;
    seat.socketId = socket.id;
    currentRoom = code;
    currentPlayerId = seat.playerId;
    socket.join(code);
    replyWithRoom('join-room-result', true, room, seat.playerId, seat.playerToken);
    broadcastRoom(room);
  });

  socket.on('reconnect-room', data => {
    const room = rooms.get(String(data?.roomCode || '').trim().toUpperCase());
    const seat = room?.seats.find(item => item.playerToken === data?.playerToken);
    if (!room || !seat) return socket.emit('reconnect-result', { success: false, error: 'Không tìm thấy ghế cần khôi phục.' });
    connectSeat(room, seat, 'reconnect-result');
  });

  socket.on('lobby-options', data => {
    const room = rooms.get(currentRoom);
    if (!room || room.host !== currentPlayerId || room.gamePhase !== 'lobby') return;
    room.comboMode = Boolean(data?.comboMode);
    broadcastRoom(room);
  });

  socket.on('start-game', () => {
    const room = rooms.get(currentRoom);
    if (!room || room.host !== currentPlayerId) return socket.emit('lobby-result', { success: false, error: 'Chỉ chủ phòng mới được bắt đầu ván.' });
    if (room.gamePhase !== 'lobby') return socket.emit('lobby-result', { success: false, error: 'Ván hiện tại chưa kết thúc.' });
    try {
      startGame(room);
      broadcastRoom(room);
    } catch (error) {
      socket.emit('lobby-result', { success: false, error: error.message });
    }
  });
  socket.on('deal-cards', () => socket.emit('lobby-result', { success: false, error: 'Dùng nút Bắt đầu ván để chia bài.' }));

  socket.on('draw-card', data => {
    const room = rooms.get(currentRoom);
    const game = room?.gameState;
    if (!claimRequest(room, data?.requestId)) return sendResult(socket, 'action-result', data?.requestId, { success: true });
    if (!game || room.gamePhase !== 'playing' || game.turnOrder[game.currentTurnIndex] !== currentPlayerId || !alive(room, currentPlayerId)) {
      return sendResult(socket, 'action-result', data?.requestId, { error: 'Chưa đến lượt của bạn.' });
    }
    if (data?.turnId !== game.turnId) return sendResult(socket, 'action-result', data?.requestId, { error: 'Lượt đã thay đổi. Hãy cập nhật bàn chơi.' });
    if (game.pendingAction || Object.values(game.pendingChoices).some(choice => choice.playerId === currentPlayerId && (choice.type === 'defuse' || choice.type === 'future'))) {
      return sendResult(socket, 'action-result', data?.requestId, { error: 'Hãy hoàn tất hành động đang chờ trước.' });
    }
    const result = drawCard(room, currentPlayerId);
    sendResult(socket, 'action-result', data?.requestId, result);
  });

  socket.on('play-card', data => {
    const room = rooms.get(currentRoom);
    if (!claimRequest(room, data?.requestId)) return sendResult(socket, 'action-result', data?.requestId, { success: true });
    const result = room ? playCard(room, currentPlayerId, data || {}) : { error: 'Phòng không tồn tại.' };
    sendResult(socket, 'action-result', data?.requestId, result);
  });

  socket.on('nope', data => {
    const room = rooms.get(currentRoom);
    const game = room?.gameState;
    if (!claimRequest(room, data?.requestId)) return sendResult(socket, 'action-result', data?.requestId, { success: true });
    const action = game?.pendingAction;
    if (!action || action.id !== data?.actionId || !alive(room, currentPlayerId)) {
      return sendResult(socket, 'action-result', data?.requestId, { error: 'Cửa sổ Chặn đã đóng.' });
    }
    if (action.passedPlayers.includes(currentPlayerId)) {
      return sendResult(socket, 'action-result', data?.requestId, { error: 'Bạn đã phản ứng trong cửa sổ này.' });
    }
    const hand = game.hands[currentPlayerId] || [];
    const index = hand.findIndex(card => card.nope);
    if (index < 0) return sendResult(socket, 'action-result', data?.requestId, { error: 'Bạn không có lá Chặn.' });
    game.discardPile.push(hand.splice(index, 1)[0]);
    action.nopeCount++;
    action.passedPlayers = [currentPlayerId];
    clearTimeout(action.timer);
    action.expiresAt = Date.now() + 5000;
    action.timer = setTimeout(() => {
      if (game.pendingAction?.id === action.id) resolvePendingAction(room);
    }, 5000);
    broadcastRoom(room);
    sendResult(socket, 'action-result', data?.requestId, { success: true });
  });

  socket.on('pass-nope', data => {
    const room = rooms.get(currentRoom);
    const action = room?.gameState?.pendingAction;
    if (!claimRequest(room, data?.requestId)) return sendResult(socket, 'action-result', data?.requestId, { success: true });
    if (!action || action.id !== data?.actionId || !alive(room, currentPlayerId) || action.passedPlayers.includes(currentPlayerId)) {
      return sendResult(socket, 'action-result', data?.requestId, { error: 'Cửa sổ Chặn đã đóng hoặc bạn đã bỏ qua.' });
    }
    action.passedPlayers.push(currentPlayerId);
    if (action.passedPlayers.length >= room.gameState.playersAlive.length) resolvePendingAction(room);
    else broadcastRoom(room);
    sendResult(socket, 'action-result', data?.requestId, { success: true });
  });

  socket.on('favor-give', data => {
    const room = rooms.get(currentRoom);
    const choice = room?.gameState && Object.values(room.gameState.pendingChoices).find(item => item.id === data?.choiceId);
    if (!choice || choice.type !== 'favor' || choice.targetId !== currentPlayerId) return sendResult(socket, 'action-result', data?.requestId, { error: 'Lựa chọn Xin Bài không còn hợp lệ.' });
    if (!giveFavor(room, choice, data?.cardId)) return sendResult(socket, 'action-result', data?.requestId, { error: 'Lá bài đã thay đổi. Hãy chọn lại.' });
    broadcastRoom(room);
    sendResult(socket, 'action-result', data?.requestId, { success: true });
  });

  socket.on('defuse-place', data => {
    const room = rooms.get(currentRoom);
    const choice = room?.gameState && Object.values(room.gameState.pendingChoices).find(item => item.id === data?.choiceId);
    if (!choice || choice.type !== 'defuse' || choice.playerId !== currentPlayerId) return sendResult(socket, 'action-result', data?.requestId, { error: 'Lựa chọn Gỡ Bom không còn hợp lệ.' });
    const position = Math.max(0, Math.min(Number(data?.position) || 0, room.gameState.drawPile.length));
    if (!resolveDefuse(room, currentPlayerId, position, choice.id)) return sendResult(socket, 'action-result', data?.requestId, { error: 'Không thể hoàn tất Gỡ Bom.' });
    sendResult(socket, 'action-result', data?.requestId, { success: true });
  });

  socket.on('dismiss-future', data => {
    const room = rooms.get(currentRoom);
    const game = room?.gameState;
    const choice = game && Object.values(game.pendingChoices).find(item => item.id === data?.choiceId);
    if (!choice || choice.type !== 'future' || choice.playerId !== currentPlayerId) return sendResult(socket, 'action-result', data?.requestId, { error: 'Thông tin tương lai không còn hợp lệ.' });
    clearTimeout(choice.timer);
    delete game.pendingChoices[choice.id];
    broadcastRoom(room);
    sendResult(socket, 'action-result', data?.requestId, { success: true });
  });

  socket.on('new-game', () => {
    const room = rooms.get(currentRoom);
    if (!room || room.host !== currentPlayerId || room.gamePhase !== 'ended') return socket.emit('lobby-result', { success: false, error: 'Chỉ chủ phòng mới được bắt đầu ván mới.' });
    try {
      startGame(room);
      broadcastRoom(room);
    } catch (error) {
      socket.emit('lobby-result', { success: false, error: error.message });
    }
  });

  socket.on('back-to-lobby', () => {
    const room = rooms.get(currentRoom);
    if (!room || room.host !== currentPlayerId) return socket.emit('lobby-result', { success: false, error: 'Chỉ chủ phòng mới được về sảnh.' });
    if (room.gamePhase === 'playing') return socket.emit('lobby-result', { success: false, error: 'Ván chơi đang diễn ra.' });
    if (room.gameState) {
      for (const choice of Object.values(room.gameState.pendingChoices)) clearTimeout(choice.timer);
      clearTimeout(room.gameState.pendingAction?.timer);
    }
    room.gamePhase = 'lobby';
    room.gameState = null;
    broadcastRoom(room);
  });

  socket.on('leave-room', () => {
    const room = rooms.get(currentRoom);
    const seat = room && getSeat(room, currentPlayerId);
    if (!room || !seat) return;
    if (room.gamePhase === 'playing') return socket.emit('lobby-result', { success: false, error: 'Không thể rời phòng khi ván đang diễn ra.' });
    const wasHost = room.host === currentPlayerId;
    Object.assign(seat, { playerId: null, playerName: '', playerToken: null, connected: false, socketId: null });
    if (wasHost) room.host = room.seats.find(item => item.playerId)?.playerId || null;
    socket.leave(room.code);
    currentRoom = null;
    currentPlayerId = null;
    if (!room.host) rooms.delete(room.code);
    else broadcastRoom(room);
    socket.emit('leave-room-result', { success: true });
  });

  socket.on('disconnect', () => {
    const room = rooms.get(currentRoom);
    const seat = room && getSeat(room, currentPlayerId);
    if (!seat || seat.socketId !== socket.id) return;
    seat.connected = false;
    seat.socketId = null;
    broadcastRoom(room);
  });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', rooms: rooms.size });
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Open http://localhost:${PORT} to play`);
  });
}

module.exports = { app, server, io, rooms, CARD_TYPES, createDeck, shuffle, startGame };
