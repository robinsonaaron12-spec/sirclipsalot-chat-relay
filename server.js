const WebSocket = require("ws");

const N8N_WEBHOOK = process.env.N8N_WEBHOOK;
const CHANNELS = (process.env.TWITCH_CHANNELS || "")
  .split(",")
  .map(x => x.trim().toLowerCase())
  .filter(Boolean);

function connect() {
  const ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443");

  ws.on("open", () => {
    ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
    ws.send("PASS SCHMOOPIIE");
    ws.send(`NICK justinfan${Math.floor(Math.random() * 80000 + 10000)}`);

    CHANNELS.forEach(channel => {
      ws.send(`JOIN #${channel}`);
      console.log(`Watching: ${channel}`);
    });
  });

  ws.on("message", async data => {
    const text = data.toString();

    for (const line of text.split("\r\n")) {
      if (line.startsWith("PING")) {
        ws.send("PONG :tmi.twitch.tv");
        continue;
      }

      if (!line.includes(" PRIVMSG #")) continue;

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

        console.log(`${channel}: ${message}`);
      } catch (error) {
        console.error("n8n error:", error.message);
      }
    }
  });

  ws.on("close", () => {
    console.log("Disconnected. Reconnecting...");
    setTimeout(connect, 5000);
  });

  ws.on("error", error => {
    console.error("Twitch error:", error.message);
  });
}

connect();

require("http")
  .createServer((req, res) => {
    res.writeHead(200);
    res.end("SirClipsAlot Twitch Chat Relay ONLINE");
  })
  .listen(process.env.PORT || 3000);
