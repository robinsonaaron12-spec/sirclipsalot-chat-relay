const WebSocket = require("ws");
const http = require("http");

const N8N_WEBHOOK = process.env.N8N_WEBHOOK;

let channels = new Set();
let ws;

function joinChannel(channel) {
  channel = channel.toLowerCase().replace("#", "").trim();
  if (!channel || channels.has(channel)) return;

  channels.add(channel);

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(`JOIN #${channel}`);
    console.log(`Watching: ${channel}`);
  }
}

function leaveChannel(channel) {
  channel = channel.toLowerCase().replace("#", "").trim();
  if (!channels.has(channel)) return;

  channels.delete(channel);

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(`PART #${channel}`);
    console.log(`Stopped: ${channel}`);
  }
}

function connectTwitch() {
  ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443");

  ws.on("open", () => {
    ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
    ws.send("PASS SCHMOOPIIE");
    ws.send(`NICK justinfan${Math.floor(Math.random() * 80000 + 10000)}`);

    channels.forEach(channel => ws.send(`JOIN #${channel}`));
  });

  ws.on("message", async data => {
    const text = data.toString();

    for (const line of text.split("\r\n")) {
      if (line.startsWith("PING")) {
        ws.send("PONG :tmi.twitch.tv");
        continue;
      }

      const match = line.match(/PRIVMSG #([^ ]+) :(.+)$/);
      if (!match) continue;

      const channel = match[1];
      const message = match[2];

      try {
        await fetch(N8N_WEBHOOK, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source: "twitch_chat",
            channel,
            message,
            timestamp: new Date().toISOString()
          })
        });
      } catch (e) {
        console.error(e.message);
      }
    }
  });

  ws.on("close", () => setTimeout(connectTwitch, 5000));
}

connectTwitch();

http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/channels") {
    let body = "";

    req.on("data", chunk => body += chunk);

    req.on("end", () => {
      try {
        const data = JSON.parse(body);
        const wanted = new Set(
          (data.channels || []).map(x => x.toLowerCase().trim())
        );

        [...channels].forEach(c => {
          if (!wanted.has(c)) leaveChannel(c);
        });

        wanted.forEach(joinChannel);

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          success: true,
          watching: [...channels]
        }));
      } catch {
        res.writeHead(400);
        res.end("Bad JSON");
      }
    });

    return;
  }

  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({
    status: "online",
    watching: [...channels]
  }));
}).listen(process.env.PORT || 3000);
