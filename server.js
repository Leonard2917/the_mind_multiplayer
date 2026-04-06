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
    room.shurikenVoteActive = false;
    room.shurikenVotes = [];

    // Recompense hardcodate conform cerinței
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

function broadcastRoomState(roomId) {
    const room = rooms[roomId];
    if (!room) return;

    // Pregătim datele jucătorilor pentru a le afișa la "masă"
    const playersData = room.players.map(pid => ({
        id: pid,
        name: room.playerNames[pid],
        cardsLeft: room.hands[pid] ? room.hands[pid].length : 0,
        hasVoted: room.shurikenVotes.includes(pid)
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
            shurikenVoteActive: room.shurikenVoteActive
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
            shurikenVotes: []
        };

        broadcastRoomState(roomId);
    });

    socket.on('joinRoom', (data) => {
        let roomId = data.room.toUpperCase();
        let playerName = data.name || "Anonim";

        if (!rooms[roomId]) {
            socket.emit('errorMsg', 'Camera nu există!');
            return;
        }
        if (rooms[roomId].isPlaying) {
            socket.emit('errorMsg', 'Jocul a început deja în această cameră!');
            return;
        }

        socket.join(roomId);
        socket.roomId = roomId;

        if (!rooms[roomId].players.includes(socket.id)) {
            rooms[roomId].players.push(socket.id);
            rooms[roomId].playerNames[socket.id] = playerName;
        }

        broadcastRoomState(roomId);
    });

    socket.on('startGame', () => {
        const roomId = socket.roomId;
        if (roomId && rooms[roomId] && rooms[roomId].host === socket.id) {
            rooms[roomId].isPlaying = true;
            rooms[roomId].level = 1;
            rooms[roomId].lives = 3;
            rooms[roomId].shurikens = 1;
            startLevel(roomId);
        }
    });

    // Votarea pentru Shuriken
    socket.on('proposeShuriken', () => {
        const room = rooms[socket.roomId];
        if (!room || !room.isPlaying || room.shurikens <= 0) return;

        if (!room.shurikenVoteActive) {
            room.shurikenVoteActive = true;
            room.shurikenVotes = [socket.id];
            room.mistakeMessage = `${room.playerNames[socket.id]} a propus folosirea unui Shuriken!`;
        } else if (!room.shurikenVotes.includes(socket.id)) {
            room.shurikenVotes.push(socket.id);
        }

        // Dacă toți au votat DA
        if (room.shurikenVotes.length === room.players.length) {
            room.shurikens--;
            room.shurikenVoteActive = false;
            room.shurikenVotes = [];
            room.mistakeMessage = "S-a folosit un Shuriken! 🌟 Toată lumea a decartat.";
            room.shurikenCards = []; 

            room.players.forEach(pid => {
                if (room.hands[pid].length > 0) {
                    const smallestCard = room.hands[pid].shift();
                    room.shurikenCards.push(smallestCard);
                }
            });

            room.shurikenCards.sort((a, b) => a - b);
            checkLevelComplete(socket.roomId);
        }

        broadcastRoomState(socket.roomId);
    });

    socket.on('playCard', (card) => {
        const roomId = socket.roomId;
        if (!roomId || !rooms[roomId] || !rooms[roomId].isPlaying) return;

        const room = rooms[roomId];
        const playerHand = room.hands[socket.id];
        const playerName = room.playerNames[socket.id];

        if (playerHand.length === 0 || playerHand[0] !== card) return;

        // Dacă cineva joacă o carte, se anulează automat orice vot pentru shuriken
        room.shurikenVoteActive = false;
        room.shurikenVotes = [];

        room.lastDiscarded = {};
        room.shurikenCards = []; 
        
        room.hands[socket.id] = playerHand.filter(c => c !== card);
        room.mistakeMessage = "";
        room.lastActionMessage = `${playerName} a jucat ${card}`; // Mesajul personalizat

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
        const roomId = socket.roomId;
        if (roomId && rooms[roomId]) {
            rooms[roomId].players = rooms[roomId].players.filter(id => id !== socket.id);
            delete rooms[roomId].playerNames[socket.id];

            if (rooms[roomId].players.length === 0) {
                delete rooms[roomId];
            } else {
                if (rooms[roomId].host === socket.id) {
                    rooms[roomId].host = rooms[roomId].players[0];
                }
                broadcastRoomState(roomId);
            }
        }
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Serverul a pornit. Accesează http://localhost:${PORT}`);
});