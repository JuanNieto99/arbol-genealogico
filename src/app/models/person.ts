export interface Person {
  id: string;
  firstName: string;
  lastName: string;
  gender?: 'M' | 'F';
  adopted?: boolean;
  nicknames?: string[];
  bio?: string;
  birthDate?: string; // YYYY-MM-DD
  deathDate?: string; // YYYY-MM-DD
  imageUrl?: string;
  fullImageUrl?: string;
  motherId?: string;
  fatherId?: string;
}
