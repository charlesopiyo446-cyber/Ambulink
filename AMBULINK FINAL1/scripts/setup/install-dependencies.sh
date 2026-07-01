#!/bin/bash
# AMBULINK - Install Dependencies Script

set -e

echo "Installing AMBULINK dependencies..."

# Backend dependencies
echo "Installing backend dependencies..."
cd backend
npm install
cd ..

# Mobile dependencies
echo "Installing mobile dependencies..."
cd mobile
npm install
cd ..

# Web dependencies
echo "Installing web dependencies..."
cd web
npm install
cd ..

echo "All dependencies installed successfully!"
