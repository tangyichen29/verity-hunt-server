const { Server } = require("socket.io");
const http = require("http");

const server = http.createServer();
const io = new Server(server, {
  cors: { origin: "*" }
});

const rooms = new Map();

function createEmptyRoom() {
  return {
    players: new Map(),
    verity: { x: 0, z: 0, yaw: 0, state: "patrol" },
    keys: [
      { x: 0, z: 0, taken: false },
      { x: 0, z: 0, taken: false }
    ],
    gameStarted: false
  };
}

io.on("connection", (socket) => {
  console.log("connected", socket.id);

  socket.on("createRoom", (username, cb) => {
    const code = Math.floor(1000 + Math.random() * 9000).toString();
    rooms.set(code, createEmptyRoom());
    const room = rooms.get(code);
    room.players.set(socket.id, {
      name: username,
      x: 0, z: 0, yaw: 0, alive: true
    });
    socket.join(code);
    cb({ ok: true, roomCode: code });
  });

  socket.on("joinRoom", ({ username, roomCode }, cb) => {
    if (!rooms.has(roomCode)) return cb({ ok: false, msg: "房间不存在" });
    const room = rooms.get(roomCode);
    if (room.players.size >= 4) return cb({ ok: false, msg: "房间已满" });

    room.players.set(socket.id, {
      name: username,
      x: 0, z: 0, yaw: 0, alive: true
    });
    socket.join(roomCode);
    cb({ ok: true });
    io.to(roomCode).emit("stateSync", exportRoom(room));
  });

  socket.on("playerMove", ({ roomCode, x, z, yaw }) => {
    if (!rooms.has(roomCode)) return;
    const p = rooms.get(roomCode).players.get(socket.id);
    if (!p || !p.alive) return;
    p.x = x;
    p.z = z;
    p.yaw = yaw;
  });

  socket.on("keyPickup", ({ roomCode, idx }) => {
    const room = rooms.get(roomCode);
    if (!room) return;
    room.keys[idx].taken = true;
    io.to(roomCode).emit("stateSync", exportRoom(room));
  });

  socket.on("verityKilled", ({ roomCode, targetId }) => {
    const room = rooms.get(roomCode);
    if (!room) return;
    const victim = room.players.get(targetId);
    if (victim) victim.alive = false;
    io.to(roomCode).emit("stateSync", exportRoom(room));
  });

  socket.on("startGame", (roomCode) => {
    const room = rooms.get(roomCode);
    if (!room) return;
    room.gameStarted = true;
    io.to(roomCode).emit("gameStart");
  });

  socket.on("disconnect", () => {
    for (const [code, room] of rooms) {
      if (room.players.has(socket.id)) {
        room.players.delete(socket.id);
        if (room.players.size === 0) {
          rooms.delete(code);
        } else {
          io.to(code).emit("stateSync", exportRoom(room));
        }
        break;
      }
    }
  });
});

function exportRoom(room) {
  return {
    players: Object.fromEntries(room.players),
    verity: room.verity,
    keys: room.keys,
    gameStarted: room.gameStarted
  };
}

setInterval(() => {
  for (const [code, room] of rooms) {
    io.to(code).emit("stateSync", exportRoom(room));
  }
}, 60);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("server running on", PORT));
