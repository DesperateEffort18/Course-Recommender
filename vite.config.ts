import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Relative paths, so the build works at a domain root or under /Course-Recommender/.
export default defineConfig({ base: './', plugins: [react(), tailwind()] });
