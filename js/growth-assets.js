// Stable IDs for Stage3. Paths are relative to index.html; neither registry evaluation
// nor access to the metadata downloads any image. Actual load is presentation-owned.
const PaletteGrowthAssets=(() => {
  'use strict';
  const GROWTH_ASSETS = {
  "book": "assets/growth/piyochiku-book.webp",
  "scenes": {
    "pointer": {
      "motion": "assets/growth/piyochiku-pointer.webp",
      "still": "assets/growth/piyochiku-pointer-still.webp",
      "cycle": 2016
    },
    "star": {
      "motion": "assets/growth/piyochiku-star.webp",
      "still": "assets/growth/piyochiku-star-still.webp",
      "cycle": 2016
    },
    "trophy": {
      "motion": "assets/growth/piyochiku-trophy.webp",
      "still": "assets/growth/piyochiku-trophy-still.webp",
      "cycle": 3024
    },
    "crown": {
      "motion": "assets/growth/piyochiku-crown.webp",
      "still": "assets/growth/piyochiku-crown-still.webp",
      "cycle": 4032
    },
    "divine": {
      "motion": "assets/growth/piyochiku-divine.webp",
      "still": "assets/growth/piyochiku-divine-still.webp",
      "cycle": 5040
    }
  }
};
  const scenes=Object.freeze({
    ...GROWTH_ASSETS.scenes,
    // Reuse the existing completion registry without changing its held pose.
    get milestone5(){return PaletteCompletionUI.asset('milestone3');},
    get confetti(){return PaletteCompletionUI.asset('milestone5');},
  });
  for (const scene of Object.values(GROWTH_ASSETS.scenes)) Object.freeze(scene);
  return Object.freeze({book:GROWTH_ASSETS.book,scenes});
})();
