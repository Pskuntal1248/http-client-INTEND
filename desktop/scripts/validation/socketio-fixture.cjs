// npm install --prefix /tmp/intend-socketio-fixture socket.io@4.8.1
const { Server } = require(
  process.env.INTEND_SOCKETIO_MODULE || '/tmp/intend-socketio-fixture/node_modules/socket.io',
);
const io = new Server(4325, { transports: ['websocket'], serveClient: false });
for (const name of ['/', '/reviewed']) {
  const n = io.of(name);
  n.use((s, next) =>
    s.handshake.auth.token === 'fixture-socket-token'
      ? next()
      : next(new Error('fixture auth rejected')),
  );
  n.on('connection', (s) => {
    s.emit('greeting', { namespace: name, text: 'fixture connected' });
    s.on('echo', (data) => s.emit('echo', { received: data, transport: s.conn.transport.name }));
  });
}
