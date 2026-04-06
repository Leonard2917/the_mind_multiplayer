const socket = io();

// Referințe DOM
const lobbyArea = document.getElementById('lobbyArea');
const gameArea = document.getElementById('gameArea');
const playerNameInput = document.getElementById('playerNameInput');
const roomInput = document.getElementById('roomInput');
const createBtn = document.getElementById('createBtn');
const joinBtn = document.getElementById('joinBtn');
const lobbyError = document.getElementById('lobbyError');

const startBtn = document.getElementById('startBtn');
const waitingMsg = document.getElementById('waitingMsg');
const proposeShurikenBtn = document.getElementById('proposeShurikenBtn');

const voteBanner = document.getElementById('voteBanner');
const voteProposer = document.getElementById('voteProposer');
const voteYesBtn = document.getElementById('voteYesBtn');
const voteNoBtn = document.getElementById('voteNoBtn');

const roomDisplay = document.getElementById('roomDisplay');
const levelDisplay = document.getElementById('levelDisplay');
const livesDisplay = document.getElementById('livesDisplay');
const shurikenDisplay = document.getElementById('shurikenDisplay');

const playersTable = document.getElementById('playersTable');
const tableCardsContainer = document.getElementById('tableCardsContainer');
const myHand = document.getElementById('myHand');
const messageArea = document.getElementById('messageArea');
const actionMessageArea = document.getElementById('actionMessageArea');

const shurikenAreaWrapper = document.getElementById('shurikenAreaWrapper');
const shurikenArea = document.getElementById('shurikenArea');

function getPlayerName() { return playerNameInput.value.trim() || "Anonim"; }

createBtn.addEventListener('click', () => socket.emit('createRoom', getPlayerName()));
joinBtn.addEventListener('click', () => {
    const room = roomInput.value.trim();
    if (room) socket.emit('joinRoom', { room: room, name: getPlayerName() });
    else lobbyError.innerText = "Introdu codul camerei!";
});

socket.on('errorMsg', (msg) => lobbyError.innerText = msg);
startBtn.addEventListener('click', () => socket.emit('startGame'));
proposeShurikenBtn.addEventListener('click', () => socket.emit('proposeShuriken'));

// Votare
voteYesBtn.addEventListener('click', () => socket.emit('castVote', 'yes'));
voteNoBtn.addEventListener('click', () => socket.emit('castVote', 'no'));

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

    // Afișare Buton Start Host
    if (!state.isPlaying) {
        startBtn.style.display = state.isHost ? 'inline-block' : 'none';
        waitingMsg.style.display = state.isHost ? 'none' : 'inline-block';
    } else {
        startBtn.style.display = 'none';
        waitingMsg.style.display = 'none';
    }

    // Gestionare Buton Propune Shuriken
    proposeShurikenBtn.style.display = (state.isPlaying && state.shurikens > 0 && !state.shurikenVoteActive) ? 'inline-block' : 'none';

    // Gestionare Banner Votare
    if (state.shurikenVoteActive) {
        voteBanner.style.display = 'block';
        voteProposer.innerText = state.shurikenProposer;
        
        // Dacă am votat deja, dezactivez butoanele vizual pt mine
        const myPlayer = state.allPlayers.find(p => p.id === socket.id);
        if (myPlayer && (myPlayer.hasVotedYes || myPlayer.hasVotedNo)) {
            voteYesBtn.disabled = true;
            voteNoBtn.disabled = true;
            voteYesBtn.style.opacity = '0.5';
            voteNoBtn.style.opacity = '0.5';
        } else {
            voteYesBtn.disabled = false;
            voteNoBtn.disabled = false;
            voteYesBtn.style.opacity = '1';
            voteNoBtn.style.opacity = '1';
        }
    } else {
        voteBanner.style.display = 'none';
    }

    // Randare Jucători
    playersTable.innerHTML = "";
    state.allPlayers.forEach(player => {
        let voteClass = '';
        if (state.shurikenVoteActive) {
            if (player.hasVotedYes) voteClass = ' voted-yes';
            if (player.hasVotedNo) voteClass = ' voted-no';
        }

        const pDiv = document.createElement('div');
        pDiv.className = `player-avatar${voteClass}`;
        pDiv.innerHTML = `
            <span class="p-name">${player.name}${player.id === socket.id ? ' (Tu)' : ''}</span>
            <span class="p-cards">${state.isPlaying ? `🃏 ${player.cardsLeft}` : '...'}</span>
        `;
        playersTable.appendChild(pDiv);
    });

    // Randare Masă - Istoric (ultimele 7 cărți pentru a încăpea pe ecran)
    tableCardsContainer.innerHTML = "";
    if (state.table.length > 0) {
        // Luăm doar ultimele 7 cărți din array
        const cardsToShow = state.table.slice(-7);
        cardsToShow.forEach((cardVal, idx) => {
            const cardEl = document.createElement('div');
            cardEl.className = 'card table-card table-card-item';
            cardEl.innerText = cardVal;
            // Dăm un z-index progresiv ca ultima carte să fie deasupra
            cardEl.style.zIndex = idx + 1;
            tableCardsContainer.appendChild(cardEl);
        });
    } else {
        const emptyCard = document.createElement('div');
        emptyCard.className = 'card empty';
        emptyCard.innerText = "...";
        tableCardsContainer.appendChild(emptyCard);
    }

    // Randare Cărți decartate (Shuriken) - doar dacă există
    shurikenArea.innerHTML = "";
    if (state.shurikenCards && state.shurikenCards.length > 0) {
        shurikenAreaWrapper.style.display = 'block';
        state.shurikenCards.forEach(cardValue => {
            const cardElement = document.createElement('div');
            cardElement.className = 'card shuriken-card';
            cardElement.innerText = cardValue;
            shurikenArea.appendChild(cardElement);
        });
    } else {
        shurikenAreaWrapper.style.display = 'none';
    }

    // Mâna Jucătorului
    myHand.innerHTML = "";
    // Animații cărți pierdute (din greșeli)
    if (state.discardedCards && state.discardedCards.length > 0) {
        state.discardedCards.forEach(cardValue => {
            const cardElement = document.createElement('div');
            cardElement.className = 'card discarded';
            cardElement.innerText = cardValue;
            myHand.appendChild(cardElement);
            setTimeout(() => { if (cardElement.parentNode) cardElement.parentNode.removeChild(cardElement); }, 2000); 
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
        alert(`Joc terminat! Ați ajuns la nivelul ${data.level}.`);
        if (startBtn.style.display === 'none') startBtn.innerText = "Joacă din nou";
    }, 500);
});

socket.on('gameWon', () => {
    setTimeout(() => {
        alert("🏆 VICTORIE! 🏆\nAți completat nivelul 8 perfect!");
        if (startBtn.style.display === 'none') startBtn.innerText = "Joacă din nou";
    }, 500);
});