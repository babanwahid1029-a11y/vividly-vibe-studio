export type FacelessView = "home" | "create" | "story-import" | "studio" | "autopilot" | "voices" | "schedule";

export type ArtStyleId =
  | "cinematic-4k"
  | "dark-realism"
  | "vibrant-anime"
  | "oil-painting"
  | "3d-pixar"
  | "3d-lego";

export type CaptionStyleId = "bold-yellow" | "neon-violet" | "minimal-white" | "crimson-thriller";

export type ColorGradeId = "cinematic" | "warm-gold" | "cold-noir" | "neon-vivid";

export type VoicePersonaId =
  | "deep-cinematic"
  | "suspense"
  | "viral-hook"
  | "documentary"
  | "warm-storyteller"
  | "news-punch"
  | "story-emma"
  | "crime-eric"
  | "my-voice";

export type MusicTrackId = "olympus-rise" | "midnight-fog" | "tokyo-2am" | "momentum-hook" | "lost-horizon";

export type SocialPlatformId = "tiktok" | "instagram" | "youtube";

export type EpisodeStatus = "Ready" | "Scheduled" | "Posted";

export type CadenceOption = "Daily" | "Twice Daily" | "3x Weekly" | "6–10 Daily";

export type DurationOption = "30–40s" | "60–70s" | "Auto 3-Part Series (Part 1, 2, 3)";

export type PublishMode = "autopilot" | "review";

export interface SocialAccount {
  id: SocialPlatformId;
  name: string;
  connected: boolean;
  handle: string;
  followers: string;
}

export interface Episode {
  id: string;
  seriesId: string;
  number: number;
  partNumber?: number;
  totalParts?: number;
  title: string;
  hook: string;
  artStyle: ArtStyleId;
  captionStyle: CaptionStyleId;
  colorGrade: ColorGradeId;
  voicePersona: VoicePersonaId;
  musicTrack: MusicTrackId;
  scenes: [string, string, string, string];
  customVoiceFiles?: [string, string, string, string];
  postCaption: string;
  hashtags: string;
  status: EpisodeStatus;
  scheduledFor: string;
  createdAt: string;
  seed: number;
}

export interface Series {
  id: string;
  title: string;
  niche: string;
  customTopic: string;
  duration: DurationOption;
  language: string;
  cadence: CadenceOption;
  artStyle: ArtStyleId;
  captionStyle: CaptionStyleId;
  colorGrade: ColorGradeId;
  voicePersona: VoicePersonaId;
  musicTrack: MusicTrackId;
  tiktokSoundUrl: string;
  platforms: SocialPlatformId[];
  publishTime: string;
  publishMode: PublishMode;
  active: boolean;
  createdAt: string;
}

export interface FacelessState {
  series: Series[];
  episodes: Episode[];
  accounts: Record<SocialPlatformId, SocialAccount>;
  selectedSeriesId: string;
  selectedEpisodeId: string;
}
