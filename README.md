# Exploding Kittens Online - Multiplayer Card Game

A real-time multiplayer Exploding Kittens card game built with Node.js, Express, and Socket.IO.

## Features
- Create and join 6-character rooms through invitation links
- 2-10 players, with stable seats and reconnection after refresh
- Oval felt-and-wood table; each player sees their seat at 6 o'clock
- Private hands, turn status, draw/discard piles, and player counts
- Complete turn flow for drawing, Exploding Kittens, Defuse, Attack, Skip, Favor, Shuffle, See the Future, Nope, and Cat Cards
- Optional special combos, off by default
- One deck for 2-5 players; two-deck custom rules for 6-10
- Responsive layout with a horizontally scrollable hand on phones

## Local Development

```bash
npm install
npm start
```

Open http://localhost:3000

## Deployment to Render.com (Free)

### Option 1: One-click Deploy
[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/YOUR_USERNAME/exploding-kittens-web)

### Option 2: Manual Setup

1. **Push to GitHub:**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/YOUR_USERNAME/exploding-kittens-web.git
   git push -u origin main
   ```

2. **Deploy on Render:**
   - Go to https://dashboard.render.com/
   - Click "New +" → "Web Service"
   - Connect your GitHub repo
   - Settings:
     - **Name:** exploding-kittens-web (or your choice)
     - **Environment:** Node
     - **Build Command:** `npm install`
     - **Start Command:** `npm start`
     - **Plan:** Free
   - Click "Create Web Service"

3. **Wait for deployment** (2-3 minutes)
   - You'll get a URL like: `https://exploding-kittens-web.onrender.com`

### Option 3: Render Blueprint (render.yaml)
A `render.yaml` file is included for infrastructure-as-code deployment.

## Deployment to Railway

1. Go to https://railway.app/
2. "New Project" → "Deploy from GitHub repo"
3. Select your repo
4. Railway auto-detects Node.js and deploys
5. Get your URL from the dashboard

## Deployment to Fly.io

```bash
flyctl launch --no-deploy
flyctl deploy
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Server port (required by hosting) | 3000 |

## Project Structure

```
├── server.js          # Express + Socket.IO server
├── package.json       # Dependencies
├── render.yaml        # Render.com deployment config
├── public/
│   ├── index.html     # Main HTML
│   ├── style.css      # Styling
│   └── client.js      # Frontend logic
```

## Testing Checklist

- [ ] Create a room and join with the invitation link in a second browser session
- [ ] Start with 2, 5, and 10 participants; verify the draw pile counts (35, 16, and 33)
- [ ] Verify only the local player's hand is visible, including after reload
- [ ] Test card play, drawing, turn changes, Nope reactions, Favor, Defuse placement, and See the Future privacy
- [ ] Check the table and hand tray at desktop and 390px mobile widths

## Tech Stack

- **Backend:** Node.js, Express, Socket.IO
- **Frontend:** Vanilla HTML/CSS/JS (no frameworks)
- **Real-time:** WebSocket (Socket.IO)
- **Storage:** In-memory (Map) - suitable for demo/testing

## Future Enhancements

- Persistent storage (Redis/Database)
- Artwork for cards
- Sound effects
- Chat system
- Spectator mode

## License

MIT