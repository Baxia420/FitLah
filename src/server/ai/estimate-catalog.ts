/**
 * Shared food catalog for quota-free estimate tests and offline development.
 * Malaysian + South Asian focus with fibre values. Synthetic reference
 * values only — used by MockEstimateProvider, clearly labelled in UI.
 */

export interface CatalogItem {
  keywords: string[];
  name: string;
  portion: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
}

export const FOOD_CATALOG: CatalogItem[] = [
  // Malaysian staples
  { keywords: ["nasi lemak"], name: "Nasi Lemak", portion: "1 plate", calories: 560, proteinG: 16, carbsG: 72, fatG: 23, fibreG: 3.5 },
  { keywords: ["fried chicken", "ayam goreng"], name: "Ayam Goreng (Fried Chicken)", portion: "1 piece", calories: 280, proteinG: 24, carbsG: 8, fatG: 17, fibreG: 0.8 },
  { keywords: ["chicken rice", "nasi ayam"], name: "Chicken Rice (Nasi Ayam)", portion: "1 plate", calories: 580, proteinG: 34, carbsG: 70, fatG: 18, fibreG: 1.5 },
  { keywords: ["roti canai"], name: "Roti Canai with Dhal", portion: "1 piece", calories: 320, proteinG: 8, carbsG: 44, fatG: 12, fibreG: 2.5 },
  { keywords: ["teh tarik"], name: "Teh Tarik", portion: "1 glass", calories: 150, proteinG: 3, carbsG: 24, fatG: 4.5, fibreG: 0 },
  { keywords: ["kopi o kosong", "kopi o"], name: "Kopi O Kosong", portion: "1 cup", calories: 10, proteinG: 0, carbsG: 2, fatG: 0, fibreG: 0 },
  { keywords: ["teh o ais limau", "teh o ais", "teh o"], name: "Teh O Ais", portion: "1 glass", calories: 60, proteinG: 0, carbsG: 15, fatG: 0, fibreG: 0 },
  { keywords: ["milo ais", "milo"], name: "Milo Ais", portion: "1 glass", calories: 190, proteinG: 5, carbsG: 32, fatG: 5, fibreG: 1.2 },
  { keywords: ["char kuey teow", "kuey teow", "kueh teow", "kuetiau"], name: "Char Kuey Teow", portion: "1 plate", calories: 740, proteinG: 26, carbsG: 78, fatG: 36, fibreG: 2 },
  { keywords: ["mee goreng", "mi goreng", "maggi goreng", "maggi"], name: "Mee Goreng Mamak", portion: "1 plate", calories: 660, proteinG: 20, carbsG: 82, fatG: 28, fibreG: 3 },
  { keywords: ["laksa"], name: "Asam Laksa", portion: "1 bowl", calories: 430, proteinG: 22, carbsG: 62, fatG: 10, fibreG: 3.5 },
  { keywords: ["nasi goreng"], name: "Nasi Goreng", portion: "1 plate", calories: 650, proteinG: 18, carbsG: 84, fatG: 24, fibreG: 2.5 },
  { keywords: ["satay"], name: "Satay (5 sticks)", portion: "5 sticks", calories: 330, proteinG: 31, carbsG: 12, fatG: 18, fibreG: 0.5 },
  { keywords: ["rendang"], name: "Beef Rendang", portion: "1 serving", calories: 380, proteinG: 26, carbsG: 8, fatG: 27, fibreG: 1.5 },
  { keywords: ["cendol"], name: "Cendol", portion: "1 bowl", calories: 380, proteinG: 4, carbsG: 62, fatG: 12, fibreG: 1 },
  { keywords: ["ais kacang", "abc"], name: "Ais Kacang (ABC)", portion: "1 bowl", calories: 320, proteinG: 4, carbsG: 64, fatG: 3, fibreG: 4 },
  { keywords: ["wantan mee", "wanton mee"], name: "Wantan Mee", portion: "1 plate", calories: 520, proteinG: 24, carbsG: 70, fatG: 15, fibreG: 2.5 },
  { keywords: ["popiah"], name: "Popiah", portion: "2 rolls", calories: 220, proteinG: 8, carbsG: 32, fatG: 6, fibreG: 3.5 },
  { keywords: ["yong tau foo", "yong tao foo"], name: "Yong Tau Foo", portion: "1 bowl", calories: 420, proteinG: 28, carbsG: 38, fatG: 15, fibreG: 4 },
  // South Asian staples
  { keywords: ["chapati", "capati", "roti", "phulka"], name: "Chapati", portion: "1 piece", calories: 120, proteinG: 3, carbsG: 20, fatG: 2.5, fibreG: 2.5 },
  { keywords: ["naan", "butter naan", "garlic naan"], name: "Naan", portion: "1 piece", calories: 320, proteinG: 8, carbsG: 50, fatG: 8, fibreG: 2 },
  { keywords: ["paratha"], name: "Paratha", portion: "1 piece", calories: 350, proteinG: 7, carbsG: 42, fatG: 16, fibreG: 3 },
  { keywords: ["briyani", "biriyani", "biryani"], name: "Chicken Briyani", portion: "1 plate", calories: 720, proteinG: 32, carbsG: 88, fatG: 25, fibreG: 4 },
  { keywords: ["dhal", "dal", "lentil", "sambar"], name: "Dhal Curry", portion: "1 bowl", calories: 230, proteinG: 12, carbsG: 30, fatG: 7, fibreG: 8 },
  { keywords: ["dosa", "thosai", "tosai"], name: "Thosai/Dosa", portion: "1 piece", calories: 170, proteinG: 4, carbsG: 28, fatG: 4, fibreG: 1.5 },
  { keywords: ["idli"], name: "Idli (2 pieces)", portion: "2 pieces", calories: 120, proteinG: 4, carbsG: 24, fatG: 0.5, fibreG: 2 },
  { keywords: ["string hoppers", "idiyappam", "putu mayam"], name: "String Hoppers", portion: "1 serving", calories: 150, proteinG: 3, carbsG: 32, fatG: 0.5, fibreG: 1 },
  { keywords: ["kottu roti", "koththu", "kottu"], name: "Kottu Roti", portion: "1 plate", calories: 680, proteinG: 24, carbsG: 78, fatG: 26, fibreG: 3 },
  { keywords: ["appam", "appa"], name: "Appam", portion: "2 pieces", calories: 180, proteinG: 3, carbsG: 36, fatG: 1.5, fibreG: 1 },
  { keywords: ["paneer"], name: "Paneer Dish", portion: "1 serving", calories: 330, proteinG: 15, carbsG: 12, fatG: 24, fibreG: 3 },
  { keywords: ["chicken curry", "ayam masak merah"], name: "Chicken Curry", portion: "1 bowl", calories: 320, proteinG: 26, carbsG: 9, fatG: 20, fibreG: 2 },
  { keywords: ["fish curry", "ikan sambal"], name: "Fish Curry", portion: "1 bowl", calories: 260, proteinG: 24, carbsG: 8, fatG: 14, fibreG: 1.5 },
  { keywords: ["mutton curry", "kambing"], name: "Mutton Curry", portion: "1 bowl", calories: 380, proteinG: 28, carbsG: 6, fatG: 26, fibreG: 1 },
  { keywords: ["vadai", "vada"], name: "Vadai", portion: "2 pieces", calories: 220, proteinG: 6, carbsG: 26, fatG: 10, fibreG: 3 },
  { keywords: ["samosa"], name: "Samosa", portion: "1 piece", calories: 150, proteinG: 3, carbsG: 18, fatG: 7, fibreG: 2 },
  { keywords: ["thali"], name: "Vegetarian Thali", portion: "1 set", calories: 750, proteinG: 22, carbsG: 105, fatG: 22, fibreG: 12 },
  // Common sides & drinks
  { keywords: ["boiled egg", "telur rebus", "soft boiled egg", "egg", "eggs"], name: "Boiled Egg", portion: "1 large", calories: 80, proteinG: 6, carbsG: 1, fatG: 5, fibreG: 0 },
  { keywords: ["extra sambal", "sambal"], name: "Extra Sambal", portion: "2 tbsp", calories: 70, proteinG: 1, carbsG: 6, fatG: 5, fibreG: 1 },
  { keywords: ["protein shake", "whey"], name: "Whey Protein Shake", portion: "1 scoop", calories: 130, proteinG: 25, carbsG: 3, fatG: 2, fibreG: 0.5 },
  { keywords: ["banana", "pisang"], name: "Banana", portion: "1 medium", calories: 105, proteinG: 1.3, carbsG: 27, fatG: 0.4, fibreG: 3.1 },
  { keywords: ["oats", "oatmeal"], name: "Oatmeal", portion: "1 bowl", calories: 260, proteinG: 9, carbsG: 46, fatG: 5, fibreG: 4 },
  { keywords: ["salad", "chicken salad", "sayur", "vegetables"], name: "Grilled Chicken Salad", portion: "1 bowl", calories: 360, proteinG: 32, carbsG: 18, fatG: 17, fibreG: 5 },
];
