import crypto from "crypto";

export const hashToken = (token: string): string => {
  return crypto.createHash("sha256").update(token).digest("hex");
};


export const compareTokenHash = (token: string, hash: string): boolean => {
  const hashedInput = hashToken(token);

  const inputBuffer = Buffer.from(hashedInput, "hex");
  const hashBuffer = Buffer.from(hash, "hex");

  if (inputBuffer.length !== hashBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(inputBuffer, hashBuffer);
};
