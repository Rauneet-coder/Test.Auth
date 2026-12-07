// This the file for loading the environment variables from a .env file using dotenv package.
import dotenv from "dotenv";
dotenv.config();

const isCI = process.env.NODE_ENV === "test" || process.env.NODE_ENV === "ci";

if (!process.env.MONGO_URL) {
    throw new Error("MONGO_URL is not defined in the environment variables");
}

if (!process.env.JWT_SECRET_ACCESS && !process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET_ACCESS is not defined in the environment variables");
}

if (!process.env.JWT_SECRET_REFRESH && !process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET_REFRESH is not defined in the environment variables");
}

// Email config is optional in CI/test environments
if (!isCI) {
    if (!process.env.GOOGLE_CLIENT_ID) {
        throw new Error("GOOGLE_CLIENT_ID is not defined in the environment variables");
    }
    if (!process.env.GOOGLE_CLIENT_SECRET) {
        throw new Error("GOOGLE_CLIENT_SECRET is not defined in the environment variables");
    }
    if (!process.env.GOOGLE_REFRESH_TOKEN) {
        throw new Error("GOOGLE_REFRESH_TOKEN is not defined in the environment variables");
    }
    if (!process.env.GOOGLE_USER) {
        throw new Error("GOOGLE_USER is not defined in the environment variables");
    }
}

const config = {
    PORT: process.env.PORT || 3000,
    NODE_ENV: process.env.NODE_ENV || "development",
    MONGO_URL: process.env.MONGO_URL,
    JWT_SECRET_ACCESS: process.env.JWT_SECRET_ACCESS || process.env.JWT_SECRET,
    JWT_SECRET_REFRESH: process.env.JWT_SECRET_REFRESH || process.env.JWT_SECRET,
    JWT_SECRET: process.env.JWT_SECRET || process.env.JWT_SECRET_ACCESS,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || "",
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || "",
    GOOGLE_REFRESH_TOKEN: process.env.GOOGLE_REFRESH_TOKEN || "",
    GOOGLE_USER: process.env.GOOGLE_USER || "",
    INCIDENT_OLLAMA_URL: process.env.INCIDENT_OLLAMA_URL || "http://127.0.0.1:11434",
    INCIDENT_OLLAMA_MODEL: process.env.INCIDENT_OLLAMA_MODEL?.trim() || ""
}

export default config;
