# Live in-game AI only behind our own capped server, with a scripted fallback

Broadcasts and Witness statements are generated live during play, but the client never calls an AI provider directly: every call goes through our own small server with a hard spending cap, and the game stays fully playable with pre-written fallback content when the AI is unavailable or the cap is hit. Hackathon judges must be able to play for free and an unplayable game is disqualified, while "use of AI in the game" is explicitly scored. This design keeps both.
