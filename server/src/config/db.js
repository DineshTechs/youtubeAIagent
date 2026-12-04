import mongoose from 'mongoose';
import { env } from './env.js';
export async function connectDb(){
  await mongoose.connect(env.mongoUri,{
    serverSelectionTimeoutMS:10000, // fail fast if Mongo is unreachable
    socketTimeoutMS:30000,          // drop a hung query after 30 s
    connectTimeoutMS:10000,
    maxPoolSize:10,                 // enough for concurrent API + autopilot queries
  });
  console.log('MongoDB connected');
}
