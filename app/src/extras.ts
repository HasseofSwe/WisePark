/**
 * Extra features that are not part of the slim core (notis -> plats -> betala, fota skylt, mina platser).
 * Off by default. Set EXPO_PUBLIC_EXTRAS=1 (e.g. in the preview build) to show them again.
 */
export const EXTRAS = process.env.EXPO_PUBLIC_EXTRAS === "1";
