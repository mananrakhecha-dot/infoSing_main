import rateLimit from "express-rate-limit";
import RedisStore from "rate-limit-redis";
import { createClient } from "redis";

const redisClient = createClient({
  url: process.env.REDIS_URL || "redis://localhost:6379",
});

redisClient.connect().catch((err: Error) => {
  console.error(
    "[RateLimit] Redis connection failed — falling back to memory store:",
    err,
  );
});

function makeStore(prefix: string) {
  return new RedisStore({
    sendCommand: (...args: string[]) => redisClient.sendCommand(args),
    prefix,
  });
}

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  store: makeStore("rl:auth:"),
  message: { error: "Too many attempts, please try again after 15 minutes" },
  standardHeaders: true,
  legacyHeaders: false,
});

export const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 3,
  store: makeStore("rl:otp:"),
  message: {
    error: "Too many OTP attempts, please try again after 10 minutes",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.body?.phone_number || (req.ip ?? "unknown"),
  validate: { keyGeneratorIpFallback: false },
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  store: makeStore("rl:api:"),
  message: { error: "Too many requests" },
  standardHeaders: true,
  legacyHeaders: false,
});

export const selfSignLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  store: makeStore("rl:selfsign:"),
  keyGenerator: (req) => req.user?.userId || (req.ip ?? "unknown"),
  message: { error: "Too many signing requests, please wait 15 minutes" },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { keyGeneratorIpFallback: false },
});
