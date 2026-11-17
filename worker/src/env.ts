export interface Env {
  DB: D1Database;
  ROOMS: DurableObjectNamespace;
  AVATARS: R2Bucket;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  FRONTEND_ORIGINS?: string;
  MEDIA_PROVIDER_ACTIVE?: string;
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  isAnonymous?: boolean;
}

export interface RoomAttachment {
  userId: string;
  nickname: string;
  avatarKey: string | null;
  roomId: string;
  mode: "chat" | "space" | "game" | "voice";
  x: number;
  y: number;
  lastMoveAt: number;
}
