/** @type {import('tailwindcss').Config} */
export default {
    content: ['./index.html', './src/**/*.{js,jsx}'],
    theme: {
        extend: {
            colors: {
                bg:       '#0b0b0f',
                bgalt:    '#14141b',
                surface:  '#1b1b24',
                border:   '#2a2a36',
                accent:   '#dcc88c',     // gamesense cream
                accent2:  '#b89c5a',
                danger:   '#ff4d5a',
                good:     '#4ade80',
            },
            fontFamily: {
                mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
            },
            boxShadow: {
                card: '0 1px 0 rgba(255,255,255,0.04), 0 10px 30px rgba(0,0,0,0.35)',
            },
        },
    },
    plugins: [],
};
