const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: "*", // Разрешить подключения с любых сайтов (в продакшене лучше указать домен вашего GitHub Pages)
    methods: ["GET", "POST"]
  }
});

// Хранилище всех зарегистрированных пользователей (в реальном проекте – база данных)
const allUsers = new Map();
// Онлайн-пользователи: ключ socket.id → информация о пользователе
const onlineUsers = new Map();

// Приветственная страница
app.get('/', (req, res) => {
  res.send('sintsex server is running');
});

io.on('connection', (socket) => {
  console.log('Новое подключение:', socket.id);

  // Регистрация
  socket.on('register', (data) => {
    const { login, password, nickname, usernameTag, avatarColor, avatarUrl, backupEmail } = data;
    // Проверки
    if (!login || !password || login.length < 2) {
      return socket.emit('register-error', 'Логин минимум 2 символа');
    }
    if (password.length < 4) {
      return socket.emit('register-error', 'Пароль минимум 4 символа');
    }
    if (allUsers.has(login)) {
      return socket.emit('register-error', 'Пользователь с таким логином уже существует');
    }
    // Сохраняем пользователя
    const newUser = {
      login,
      password, // в реальном проекте нужно хешировать (bcrypt)
      nickname: nickname || login,
      usernameTag: usernameTag || login.toLowerCase(),
      avatarColor: avatarColor || '#6c5ce7',
      avatarUrl: avatarUrl || '',
      backupEmail: backupEmail || ''
    };
    allUsers.set(login, newUser);
    socket.emit('register-success', { login: newUser.login });
    console.log(`Зарегистрирован: ${login}`);
  });

  // Вход
  socket.on('login', (data) => {
    const { login, password } = data;
    const user = allUsers.get(login);
    if (!user) {
      return socket.emit('login-error', 'Пользователь не найден');
    }
    if (user.password !== password) {
      return socket.emit('login-error', 'Неверный пароль');
    }
    // Публичная информация (без пароля)
    const publicUser = {
      login: user.login,
      nickname: user.nickname,
      usernameTag: user.usernameTag,
      avatarColor: user.avatarColor,
      avatarUrl: user.avatarUrl
    };
    onlineUsers.set(socket.id, publicUser);
    socket.emit('login-success', {
      user: publicUser,
      usersOnline: Array.from(onlineUsers.values())
    });
    // Сообщаем остальным, что кто-то зашёл
    socket.broadcast.emit('user-joined', publicUser);
    // Всем рассылаем обновлённый список онлайн
    broadcastOnlineUsers();
    console.log(`Вошел: ${login}`);
  });

  // Сообщение чата
  socket.on('chat-message', (msg) => {
    // msg = { to, from, text, time }
    const targetEntry = [...onlineUsers.entries()].find(([id, u]) => u.login === msg.to);
    if (targetEntry) {
      io.to(targetEntry[0]).emit('chat-message', msg);
    }
  });

  // Сигнализация WebRTC
  socket.on('call-offer', (data) => {
    const targetEntry = [...onlineUsers.entries()].find(([id, u]) => u.login === data.target);
    if (targetEntry) {
      io.to(targetEntry[0]).emit('call-offer', data);
    }
  });
  socket.on('call-answer', (data) => {
    const targetEntry = [...onlineUsers.entries()].find(([id, u]) => u.login === data.target);
    if (targetEntry) {
      io.to(targetEntry[0]).emit('call-answer', data);
    }
  });
  socket.on('ice-candidate', (data) => {
    const targetEntry = [...onlineUsers.entries()].find(([id, u]) => u.login === data.target);
    if (targetEntry) {
      io.to(targetEntry[0]).emit('ice-candidate', data);
    }
  });
  socket.on('call-end', (data) => {
    const targetEntry = [...onlineUsers.entries()].find(([id, u]) => u.login === data.target);
    if (targetEntry) {
      io.to(targetEntry[0]).emit('call-end', data);
    }
  });

  // Отключение
  socket.on('disconnect', () => {
    const user = onlineUsers.get(socket.id);
    if (user) {
      onlineUsers.delete(socket.id);
      io.emit('user-left', user);
      broadcastOnlineUsers();
      console.log(`Вышел: ${user.login}`);
    }
  });

  // Вспомогательная функция
  function broadcastOnlineUsers() {
    io.emit('users-list', Array.from(onlineUsers.values()));
  }
});

// Запуск сервера на порту, указанном в переменной окружения или 3000
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Сервер sintsex запущен на порту ${PORT}`);
});