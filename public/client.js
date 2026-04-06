const socket = io();

const lobbyArea = document.getElementById('lobbyArea');
const gameArea = document.getElementById('gameArea');
const playerNameInput = document.getElementById('playerNameInput');
const roomInput = document.getElementById('roomInput');
const createBtn = document.getElementById('createBtn');
const joinBtn = document.getElementById('joinBtn');
const lobbyError = document.getElementById('lobbyError');

const startBtn = document.getElementById('startBtn');
const waitingMsg = document.getElementById('waitingMsg');
const useShurikenBtn = document.getElementById('useShurikenBtn');

const roomDisplay = document.getElementById('roomDisplay');
const levelDisplay = document.getElementById('levelDisplay');
const livesDisplay = document.getElementById('livesDisplay');
const shurikenDisplay = document.getElementById('shurikenDisplay');

const playersTable = document.getElementById('playersTable');
const tableTopCard = document.getElementById('tableTopCard');
const myHand = document.getElementById('myHand');
const messageArea = document.getElementById('messageArea');
const actionMessageArea = document.getElementById('actionMessageArea');
const shurikenArea = document.getElementById('shurikenArea');

function getPlayerName() {
    return playerNameInput.value.trim() || "Anonim";
}

createBtn.addEventListener('click', () => {
    socket.emit('createRoom', getPlayerName());
});

joinBtn.addEventListener('click', () => {
    const room = roomInput.value.trim();
    if (room) {
        socket.emit('joinRoom', { room: room, name: getPlayerName() });
    } else {
        lobbyError.innerText = "Te rugăm să introduci un cod!";
    }
});

socket.on('errorMsg', (msg) => {
    lobbyError.innerText = msg;
});

startBtn.addEventListener('click', () => {
    socket.emit('startGame');
});

useShurikenBtn.addEventListener('click', () => {
    socket.emit('proposeShuriken');
});

socket.on('gameState', (state) => {
    if (lobbyArea.style.display !== 'none') {
        lobbyArea.style.display = 'none';
        gameArea.style.display = 'block';
    }

    roomDisplay.innerText = state.roomId;
    levelDisplay.innerText = state.level;
    livesDisplay.innerText = state.lives;
    shurikenDisplay.innerText = state.shurikens;
    messageArea.innerText = state.mistakeMessage;
    actionMessageArea.innerText = state.lastActionMessage;

    // Afișare butoane de Host
    if (!state.isPlaying) {
        if (state.isHost) {
            startBtn.style.display = 'inline-block';
            waitingMsg.style.display = 'none';
        } else {
            startBtn.style.display = 'none';
            waitingMsg.style.display = 'inline-block';
        }
    } else {
        startBtn.style.display = 'none';
        waitingMsg.style.display = 'none';
    }

    // Gestionare logica Buton Shuriken Vot
    if (state.isPlaying && state.shurikens > 0) {
        useShurikenBtn.style.display = 'inline-block';
        if (state.shurikenVoteActive) {
            const myVoteCast = state.allPlayers.find(p => p.id === socket.id)?.hasVoted;
            if (myVoteCast) {
                useShurikenBtn.innerText = "Ai votat ✓";
                useShurikenBtn.classList.remove('voting');
                useShurikenBtn.disabled = true;
            } else {
                useShurikenBtn.innerText = "Aprobă DA!";
                useShurikenBtn.classList.add('voting');
                useShurikenBtn.disabled = false;
            }
        } else {
            useShurikenBtn.innerText = "Propune Shuriken";
            useShurikenBtn.classList.remove('voting');
            useShurikenBtn.disabled = false;
        }
    } else {
        useShurikenBtn.style.display = 'none';
    }

    // Generare Masă Jucători
    playersTable.innerHTML = "";
    state.allPlayers.forEach(player => {
        const pDiv = document.createElement('div');
        pDiv.className = 'player-avatar' + (player.hasVoted && state.shurikenVoteActive ? ' voted' : '');
        
        const nameSpan = document.createElement('span');
        nameSpan.className = 'p-name';
        nameSpan.innerText = player.name + (player.id === socket.id ? " (Tu)" : "");
        
        const cardsSpan = document.createElement('span');
        cardsSpan.className = 'p-cards';
        cardsSpan.innerText = state.isPlaying ? `🃏 ${player.cardsLeft} cărți` : "În așteptare";
        
        pDiv.appendChild(nameSpan);
        pDiv.appendChild(cardsSpan);
        playersTable.appendChild(pDiv);
    });

    // Masa principală
    if (state.table.length > 0) {
        const topCard = state.table[state.table.length - 1];
        if (tableTopCard.innerText != topCard) {
            tableTopCard.innerText = topCard;
            tableTopCard.className = 'card table-card';
        }
    } else {
        tableTopCard.innerText = "...";
        tableTopCard.className = 'card empty';
    }

    // Shuriken decartate
    shurikenArea.innerHTML = "";
    if (state.shurikenCards && state.shurikenCards.length > 0) {
        state.shurikenCards.forEach(cardValue => {
            const cardElement = document.createElement('div');
            cardElement.className = 'card shuriken-card';
            cardElement.innerText = cardValue;
            shurikenArea.appendChild(cardElement);
        });
    }

    // Mâna ta
    myHand.innerHTML = "";
    if (state.discardedCards && state.discardedCards.length > 0) {
        state.discardedCards.forEach(cardValue => {
            const cardElement = document.createElement('div');
            cardElement.className = 'card discarded';
            cardElement.innerText = cardValue;
            myHand.appendChild(cardElement);
            setTimeout(() => {
                if (cardElement.parentNode) cardElement.parentNode.removeChild(cardElement);
            }, 2200); 
        });
    }

    state.hand.forEach((cardValue, index) => {
        const cardElement = document.createElement('div');
        cardElement.className = 'card';
        cardElement.innerText = cardValue;
        
        if (index === 0) {
            cardElement.classList.add('playable');
            cardElement.addEventListener('click', () => {
                if (state.isPlaying) socket.emit('playCard', cardValue);
            });
        } else {
            cardElement.classList.add('locked');
        }
        
        myHand.appendChild(cardElement);
    });
});

socket.on('gameOver', (data) => {
    setTimeout(() => {
        alert(`Ai rămas fără vieți! Joc terminat la nivelul ${data.level}.`);
        if (startBtn.style.display === 'none') {
            startBtn.innerText = "Joacă din nou";
        }
    }, 500);
});

socket.on('gameWon', () => {
    setTimeout(() => {
        alert("🏆 VICTORIE! 🏆\nAți completat nivelul 8 cu succes! Sunteți sincronizați perfect!");
        if (startBtn.style.display === 'none') {
            startBtn.innerText = "Joacă din nou";
        }
    }, 500);
});