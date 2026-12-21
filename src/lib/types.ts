export interface Profile {
  id: string;
  username: string;
  full_name: string;
  age_confirmed: boolean;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  created_at: string;
}
