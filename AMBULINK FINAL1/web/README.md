# AMBULINK Web Dashboard

Emergency Ambulance Dispatch System - Web Dashboard

## Overview

The AMBULINK web dashboard is a React-based admin interface for managing the ambulance dispatch system. It provides real-time monitoring, fleet management, and analytics capabilities.

## Features

- **Dashboard**: Real-time KPIs and system overview
- **Live Map**: Real-time fleet tracking on Google Maps
- **Request Management**: View and manage dispatch requests
- **Fleet Management**: Manage ambulances and drivers
- **Reports**: Analytics and performance reports
- **User Management**: Role-based access control

## Tech Stack

- **Framework**: React 18 + TypeScript
- **Build Tool**: Vite
- **Styling**: Tailwind CSS
- **State Management**: Zustand
- **HTTP Client**: Axios
- **Routing**: React Router v6
- **Real-time**: WebSocket

## Getting Started

### Prerequisites

- Node.js 20 LTS or higher
- npm or yarn

### Installation

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Update .env with your configuration
```

### Development

```bash
# Start development server
npm run dev

# Server will run on http://localhost:3000
```

### Build

```bash
# Build for production
npm run build

# Preview production build
npm run preview
```

## Project Structure

```
web/
├── src/
│   ├── pages/          # Page components
│   ├── components/     # Reusable components
│   ├── stores/         # Zustand state stores
│   ├── services/       # API and WebSocket services
│   ├── utils/          # Utility functions
│   ├── styles/         # Global styles
│   ├── App.tsx         # Main app component
│   └── main.tsx        # Entry point
├── public/             # Static assets
├── index.html          # HTML template
├── vite.config.ts      # Vite configuration
├── tailwind.config.js  # Tailwind configuration
└── package.json        # Dependencies
```

## Environment Variables

```env
VITE_API_URL=http://localhost:5000/api/v1
VITE_WS_URL=ws://localhost:5000
VITE_GOOGLE_MAPS_API_KEY=your_api_key
```

## Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint

## User Roles

The dashboard supports the following roles:

- **Hospital Admin**: Request management, fleet monitoring
- **Fleet Manager**: Fleet and driver management
- **Hospital Sysadmin**: User and system management
- **Super Admin**: Platform-wide administration

## API Integration

The dashboard connects to the AMBULINK backend API:

- Base URL: `http://localhost:5000/api/v1`
- Authentication: JWT Bearer tokens
- WebSocket: Real-time updates

## Contributing

1. Follow the existing code style
2. Use TypeScript for type safety
3. Write clean, maintainable code
4. Test your changes thoroughly

## License

Copyright © 2025 AMBULINK - Gulu University

## Version

2.1.0 - React + Vite Edition
