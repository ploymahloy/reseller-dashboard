const URL_MAP = {
    development: 'http://localhost:3000',
    // qa: 'https://qa.example.com',
    // production: 'https://api.example.com',
} as const;

export type Environment = keyof typeof URL_MAP;

const isEnvironment = (value: string | undefined): value is Environment =>
    value === 'development';

const currentEnv: Environment = isEnvironment(process.env.NODE_ENV)
    ? process.env.NODE_ENV
    : 'development';

const envApiUrl = import.meta.env.VITE_API_URL;

export const BASE_URL =
    typeof envApiUrl === "string" && envApiUrl !== ""
        ? envApiUrl
        : URL_MAP[currentEnv];