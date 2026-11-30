# Exploding Kittens Online - Multiplayer Card Game

A real-time multiplayer Exploding Kittens card game built with Node.js, Express, and Socket.IO.

## Features
- Create/join rooms with 6-character codes
- Invite links with auto-fill room code
- 2-10 players per room
- Real-time seat updates
- Card dealing (52 cards, 5 per player)
- Private cards - only you see your cards
- Host controls: Deal, Re-deal, Back to lobby
- Page refresh resilience - restores your seat and cards
- Mobile-friendly responsive design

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

- [ ] Create room → Get room code
- [ ] Share invite link → Friend joins with pre-filled code
- [ ] 2+ players → Host sees "Chia bài thử" button enabled
- [ ] Click "Chia bài thử" → Each player sees 5 unique cards (01-52)
- [ ] Other players see only card backs + count
- [ ] Click "Chia lại" → New random cards dealt
- [ ] Click "Về sảnh" → Back to lobby, cards cleared
- [ ] Refresh page → Seat and cards restored
- [ ] Player leaves → Seat freed, others notified
- [ ] Host leaves → New host assigned automatically
- [ ] Room full (10) → Shows "Phòng đã đầy"

## Tech Stack

- **Backend:** Node.js, Express, Socket.IO
- **Frontend:** Vanilla HTML/CSS/JS (no frameworks)
- **Real-time:** WebSocket (Socket.IO)
- **Storage:** In-memory (Map) - suitable for demo/testing

## Future Enhancements

- Persistent storage (Redis/Database)
- Game logic (Exploding Kitten cards, actions)
- Animations and card graphics
- Sound effects
- Chat system
- Spectator mode

## License

MIT