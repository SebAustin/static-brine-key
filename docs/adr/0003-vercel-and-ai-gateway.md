# Host on Vercel and route live AI through the Vercel AI Gateway

The game build and its small AI server are deployed together on Vercel, and every live model call (Broadcast text, Witness lines, text-to-speech) goes through the Vercel AI Gateway rather than straight to a provider. The Gateway gives us a spending cap, model fallback and usage logs as platform features, which is what ADR-0002 depends on; one deploy target keeps a solo build simple. Considered: Cloudflare Workers with OpenRouter, which would have needed us to build the cap and fallback ourselves.
