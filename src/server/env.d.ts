import type { MatchRoom } from './MatchRoom.ts';

declare global {
  namespace Cloudflare {
    interface Env {
      MATCH: DurableObjectNamespace<MatchRoom>;
      ROOM_CREATE_LIMITER?: RateLimit;
      LOCATION_HINT: string;
    }
  }
}
