const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const rooms = {};

function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

function startLevel(roomId) {
    const room = rooms[roomId];
    let deck = Array.from({ length: 100 }, (_, i) => i + 1);
    deck = shuffle(deck);

    room.hands = {};
    room.table = [];
    room.mistakeMessage = `Nivelul ${room.level} a început!`;
    room.lastActionMessage = "";
    room.lastDiscarded = {}; 
    room.shurikenCards = []; 
    
    // Noul sistem de vot
    room.shurikenVoteActive = false;
    room.shurikenVotes = { yes: [], no: [] };
    room.shurikenProposer = "";

    if ([2, 5, 7].includes(room.level)) room.shurikens++;
    if ([3, 4, 8].includes(room.level)) room.lives++;

    room.players.forEach(socketId => {
        room.hands[socketId] = deck.splice(0, room.level).sort((a, b) => a - b);
    });

    broadcastRoomState(roomId);
}

function checkLevelComplete(roomId) {
    const room = rooms[roomId];
    const totalCardsLeft = room.players.reduce((sum, pid) => sum + room.hands[pid].length, 0);

    if (totalCardsLeft === 0 && room.lives > 0) {
        if (room.level === 8) {
            room.isPlaying = false;
            io.to(roomId).emit('gameWon');
        } else {
            room.level++;
            room.mistakeMessage = "Nivel complet! Pregătiți-vă...";
            setTimeout(() => startLevel(roomId), 4000);
        }
    }
}

function executeShuriken(roomId) {
    const room = rooms[roomId];
    room.shurikens--;
    room.shurikenVoteActive = false;
    room.shurikenVotes = { yes: [], no: [] };
    room.mistakeMessage = "Vot acceptat! S-a folosit un Shuriken! 🌟";
    room.shurikenCards = []; 

    room.players.forEach(pid => {
        if (room.hands[pid].length > 0) {
            const smallestCard = room.hands[pid].shift();
            room.shurikenCards.push(smallestCard);
        }
    });

    room.shurikenCards.sort((a, b) => a - b);
    checkLevelComplete(roomId);
}

function checkShurikenVotes(roomId) {
    const room = rooms[roomId];
    const totalPlayers = room.players.length;
    const yesCount = room.shurikenVotes.yes.length;
    const noCount = room.shurikenVotes.no.length;

    // Condiție de majoritate: peste 50%
    const neededForMajority = Math.floor(totalPlayers / 2) + 1;

    if (yesCount >= neededForMajority) {
        executeShuriken(roomId);
    } else if (yesCount + noCount === totalPlayers) {
        // Toată lumea a votat, dar DA nu a luat majoritate
        room.shurikenVoteActive = false;
        room.shurikenVotes = { yes: [], no: [] };
        room.mistakeMessage = "Votul pentru Shuriken a fost respins.";
    }
}

function broadcastRoomState(roomId) {
    const room = rooms[roomId];
    if (!room) return;

    const playersData = room.players.map(pid => ({
        id: pid,
        name: room.playerNames[pid],
        cardsLeft: room.hands[pid] ? room.hands[pid].length : 0,
        hasVotedYes: room.shurikenVotes.yes.includes(pid),
        hasVotedNo: room.shurikenVotes.no.includes(pid)
    }));

    room.players.forEach(socketId => {
        const stateForPlayer = {
            roomId: roomId,
            isHost: room.host === socketId,
            level: room.level,
            lives: room.lives,
            shurikens: room.shurikens,
            table: room.table,
            hand: room.hands[socketId] || [],
            discardedCards: room.lastDiscarded[socketId] || [],
            shurikenCards: room.shurikenCards,
            playersCount: room.players.length,
            isPlaying: room.isPlaying,
            mistakeMessage: room.mistakeMessage,
            lastActionMessage: room.lastActionMessage,
            allPlayers: playersData,
            shurikenVoteActive: room.shurikenVoteActive,
            shurikenProposer: room.shurikenProposer
        };
        io.to(socketId).emit('gameState', stateForPlayer);
    });
}

io.on('connection', (socket) => {
    socket.on('createRoom', (playerName) => {
        const roomId = Math.random().toString(36).substring(2, 7).toUpperCase();
        socket.join(roomId);
        socket.roomId = roomId;

        rooms[roomId] = {
            host: socket.id,
            players: [socket.id],
            playerNames: { [socket.id]: playerName || "Anonim" },
            level: 1,
            lives: 3,
            shurikens: 1,
            hands: {},
            table: [],
            isPlaying: false,
            mistakeMessage: "",
            lastActionMessage: "",
            lastDiscarded: {},
            shurikenCards: [],
            shurikenVoteActive: false,
            shurikenVotes: { yes: [], no: [] },
            shurikenProposer: ""
        };

        broadcastRoomState(roomId);
    });

    socket.on('joinRoom', (data) => {
        let roomId = data.room.toUpperCase();
        let playerName = data.name || "Anonim";

        if (!rooms[roomId]) return socket.emit('errorMsg', 'Camera nu există!');
        if (rooms[roomId].isPlaying) return socket.emit('errorMsg', 'Jocul a început deja!');

        socket.join(roomId);
        socket.roomId = roomId;

        if (!rooms[roomId].players.includes(socket.id)) {
            rooms[roomId].players.push(socket.id);
            rooms[roomId].playerNames[socket.id] = playerName;
        }

        broadcastRoomState(roomId);
    });

    socket.on('startGame', () => {
        if (socket.roomId && rooms[socket.roomId] && rooms[socket.roomId].host === socket.id) {
            const room = rooms[socket.roomId];
            room.isPlaying = true;
            room.level = 1;
            room.lives = 3;
            room.shurikens = 1;
            startLevel(socket.roomId);
        }
    });

    socket.on('proposeShuriken', () => {
        const room = rooms[socket.roomId];
        if (!room || !room.isPlaying || room.shurikens <= 0 || room.shurikenVoteActive) return;

        room.shurikenVoteActive = true;
        // Cel care propune votează DA automat
        room.shurikenVotes = { yes: [socket.id], no: [] };
        room.shurikenProposer = room.playerNames[socket.id];
        room.mistakeMessage = `${room.shurikenProposer} propune un Shuriken! (Așteptăm voturi...)`;
        
        checkShurikenVotes(socket.roomId);
        broadcastRoomState(socket.roomId);
    });

    socket.on('castVote', (voteType) => {
        const room = rooms[socket.roomId];
        if (!room || !room.shurikenVoteActive) return;

        // Nu lăsăm pe cineva să voteze de 2 ori
        if (!room.shurikenVotes.yes.includes(socket.id) && !room.shurikenVotes.no.includes(socket.id)) {
            if (voteType === 'yes') room.shurikenVotes.yes.push(socket.id);
            if (voteType === 'no') room.shurikenVotes.no.push(socket.id);
            
            checkShurikenVotes(socket.roomId);
            broadcastRoomState(socket.roomId);
        }
    });

    socket.on('playCard', (card) => {
        const roomId = socket.roomId;
        if (!roomId || !rooms[roomId] || !rooms[roomId].isPlaying) return;

        const room = rooms[roomId];
        const playerHand = room.hands[socket.id];
        const playerName = room.playerNames[socket.id];

        if (playerHand.length === 0 || playerHand[0] !== card) return;

        // Dacă o carte e jucată, votul curent pică automat
        if (room.shurikenVoteActive) {
            room.shurikenVoteActive = false;
            room.shurikenVotes = { yes: [], no: [] };
            room.mistakeMessage = "Vot anulat deoarece o carte a fost jucată!";
        }

        room.lastDiscarded = {};
        room.shurikenCards = []; 
        room.hands[socket.id] = playerHand.filter(c => c !== card);
        room.lastActionMessage = `${playerName} a jucat ${card}`;

        let mistakeHappened = false;

        room.players.forEach(pid => {
            if (pid !== socket.id) {
                const smallerCards = room.hands[pid].filter(c => c < card);
                if (smallerCards.length > 0) {
                    mistakeHappened = true;
                    room.lastDiscarded[pid] = smallerCards;
                    room.hands[pid] = room.hands[pid].filter(c => c >= card);
                }
            }
        });

        if (mistakeHappened) {
            room.lives--;
            room.mistakeMessage = `Eroare! ${playerName} a jucat ${card}, dar existau cărți mai mici!`;
        }

        room.table.push(card);

        checkLevelComplete(roomId);

        if (room.lives <= 0) {
            room.isPlaying = false;
            room.mistakeMessage = "Ați rămas fără vieți!";
            io.to(roomId).emit('gameOver', { level: room.level });
        }

        broadcastRoomState(roomId);
    });

    socket.on('disconnect', () => {
        if (socket.roomId && rooms[socket.roomId]) {
            const room = rooms[socket.roomId];
            room.players = room.players.filter(id => id !== socket.id);
            delete room.playerNames[socket.id];

            if (room.players.length === 0) {
                delete rooms[socket.roomId];
            } else {
                if (room.host === socket.id) room.host = room.players[0];
                broadcastRoomState(socket.roomId);
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Serverul a pornit la portul ${PORT}`);
});