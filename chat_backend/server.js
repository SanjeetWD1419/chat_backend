const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const app = express();
app.use(cors()); // allow cross-origin requests

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // you can change to your frontend domain later
    methods: ["GET", "POST"]
  }
});

// Simple in-memory structures (not persistent)
const usersBySocket = {}; // socketId => { username, room }
const rooms = {}; // roomName => [username, ...]

io.on("connection", (socket) => {
  console.log("🔗 connected:", socket.id);

  socket.on("joinRoom", ({ username, room }) => {
    if (!username || !room) {
      socket.emit("joinError", "Username and room are required.");
      return;
    }

    socket.join(room);
    usersBySocket[socket.id] = { username, room };

    if (!rooms[room]) rooms[room] = [];
    rooms[room].push(username);

    // Notify the joining user
    socket.emit("message", { user: "system", text: `Welcome ${username}!` });

    // Notify others in room
    socket.to(room).emit("message", {
      user: "system",
      text: `${username} has joined the room.`
    });

    // Send current room users to everyone in room
    io.to(room).emit("roomUsers", { room, users: rooms[room] });

    console.log(`${username} joined ${room}`);
  });

  socket.on("createAndJoinRoom", ({ username, room }) => {
    // treat as same as joinRoom - rooms are auto-created
    socket.emit("created", room); // optional ack for frontend
    socket.emit("joinRoom", { username, room }); // not actually triggering, just illustrative
    // But we'll just reuse joinRoom handler by calling it:
    socket.join(room);
    usersBySocket[socket.id] = { username, room };
    if (!rooms[room]) rooms[room] = [];
    rooms[room].push(username);

    socket.emit("message", { user: "system", text: `Room ${room} created and you joined.` });
    socket.to(room).emit("message", { user: "system", text: `${username} has joined the room.` });
    io.to(room).emit("roomUsers", { room, users: rooms[room] });
  });

  socket.on("chatMessage", (message) => {
    const user = usersBySocket[socket.id];
    if (!user || !user.room) return;
    const payload = { user: user.username, text: message, time: new Date().toISOString() };
    io.to(user.room).emit("message", payload);
  });

  socket.on("leaveRoom", () => {
    const user = usersBySocket[socket.id];
    if (!user) return;
    const { username, room } = user;

    socket.leave(room);
    rooms[room] = (rooms[room] || []).filter((u) => u !== username);
    delete usersBySocket[socket.id];

    io.to(room).emit("message", { user: "system", text: `${username} left the room.` });
    io.to(room).emit("roomUsers", { room, users: rooms[room] });
  });

  socket.on("disconnect", () => {
    const user = usersBySocket[socket.id];
    if (user) {
      const { username, room } = user;
      rooms[room] = (rooms[room] || []).filter((u) => u !== username);
      io.to(room).emit("message", { user: "system", text: `${username} disconnected.` });
      io.to(room).emit("roomUsers", { room, users: rooms[room] });
      delete usersBySocket[socket.id];
    }
    console.log("❌ disconnected:", socket.id);
  });
});

app.get("/", (req, res) => {
  res.send("✅ Chat server is running");
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🚀 Server listening on port ${PORT}`));
