// Application state
const appState = {
    isSharing: false,
    isTracking: false,
    currentRoom: null,
    watchId: null,
    map: null,
    markers: {},
    simulatedConnections: {},
    updateInterval: null
};

// Configuration from provided data
const config = {
    mapConfig: {
        defaultCenter: [40.7128, -74.0060],
        defaultZoom: 13,
        tileLayer: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
    },
    sampleRooms: {
        "DEMO123": {
            lat: 40.7580,
            lng: -73.9855,
            timestamp: "2025-09-27T23:00:00Z",
            viewers: 2
        }
    },
    errorMessages: {
        locationDenied: "Location access denied. Please enable location sharing to use this feature.",
        locationUnavailable: "Location unavailable. Please check your device settings.",
        invalidRoom: "Invalid room ID. Please check the ID and try again.",
        connectionFailed: "Connection failed. Please try again."
    }
};

// DOM elements
const elements = {
    shareLocationBtn: document.getElementById('share-location-btn'),
    stopSharingBtn: document.getElementById('stop-sharing-btn'),
    connectBtn: document.getElementById('connect-btn'),
    disconnectBtn: document.getElementById('disconnect-btn'),
    roomIdInput: document.getElementById('room-id-input'),
    roomIdDisplay: document.getElementById('room-id-display'),
    copyRoomIdBtn: document.getElementById('copy-room-id'),
    permissionStatus: document.getElementById('permission-status'),
    sharingStatus: document.getElementById('sharing-status'),
    connectionStatus: document.getElementById('connection-status'),
    mapStatus: document.getElementById('map-status'),
    viewerCount: document.getElementById('viewer-count'),
    currentCoords: document.getElementById('current-coords'),
    trackedCoords: document.getElementById('tracked-coords'),
    lastUpdate: document.getElementById('last-update'),
    roomInfo: document.getElementById('room-info'),
    trackingInfo: document.getElementById('tracking-info'),
    toastContainer: document.getElementById('toast-container')
};

// Initialize application
document.addEventListener('DOMContentLoaded', function() {
    initializeMap();
    setupEventListeners();
    loadSampleData();
});

// Initialize Leaflet map
function initializeMap() {
    appState.map = L.map('map').setView(config.mapConfig.defaultCenter, config.mapConfig.defaultZoom);
    
    L.tileLayer(config.mapConfig.tileLayer, {
        attribution: '© OpenStreetMap contributors'
    }).addTo(appState.map);

    updateMapStatus('Ready');
    showToast('Map initialized successfully', 'success');
}

// Setup event listeners
function setupEventListeners() {
    elements.shareLocationBtn.addEventListener('click', startSharingLocation);
    elements.stopSharingBtn.addEventListener('click', stopSharingLocation);
    elements.connectBtn.addEventListener('click', connectToRoom);
    elements.disconnectBtn.addEventListener('click', disconnectFromRoom);
    elements.copyRoomIdBtn.addEventListener('click', copyRoomId);
    elements.roomIdInput.addEventListener('input', validateRoomInput);
    elements.roomIdInput.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
            connectToRoom();
        }
    });
}

// Load sample data for demo
function loadSampleData() {
    // Store sample room in localStorage for demo
    const existingRooms = JSON.parse(localStorage.getItem('locationRooms') || '{}');
    const updatedRooms = { ...existingRooms, ...config.sampleRooms };
    localStorage.setItem('locationRooms', JSON.stringify(updatedRooms));
    showToast('Demo room DEMO123 is available for testing', 'info');
}

// Location sharing functions
async function startSharingLocation() {
    try {
        setButtonLoading(elements.shareLocationBtn, true);
        updatePermissionStatus('Requesting...');

        // Check geolocation support
        if (!navigator.geolocation) {
            throw new Error('Geolocation is not supported by this browser');
        }

        // Request permission and get position
        const position = await getCurrentPosition();
        updatePermissionStatus('Granted');
        
        // Generate room ID
        const roomId = generateRoomId();
        appState.currentRoom = roomId;
        appState.isSharing = true;

        // Update UI
        elements.roomIdDisplay.value = roomId;
        elements.shareLocationBtn.classList.add('hidden');
        elements.stopSharingBtn.classList.remove('hidden');
        elements.roomInfo.classList.remove('hidden');
        updateSharingStatus('Active');

        // Start location watching
        startLocationWatching();
        
        // Create room in storage
        createRoom(roomId, position.coords.latitude, position.coords.longitude);
        
        // Add marker to map
        addLocationMarker(position.coords.latitude, position.coords.longitude, 'sharing', 'Your Location');
        
        // Update coordinates display
        updateCurrentCoords(position.coords.latitude, position.coords.longitude);
        
        showToast(`Room ${roomId} created successfully`, 'success');
        
    } catch (error) {
        handleLocationError(error);
        updatePermissionStatus('Denied');
    } finally {
        setButtonLoading(elements.shareLocationBtn, false);
    }
}

function stopSharingLocation() {
    appState.isSharing = false;
    
    if (appState.watchId) {
        navigator.geolocation.clearWatch(appState.watchId);
        appState.watchId = null;
    }
    
    // Remove room from storage
    if (appState.currentRoom) {
        removeRoom(appState.currentRoom);
        removeMarker(appState.currentRoom);
    }
    
    // Reset UI
    elements.shareLocationBtn.classList.remove('hidden');
    elements.stopSharingBtn.classList.add('hidden');
    elements.roomInfo.classList.add('hidden');
    updateSharingStatus('Inactive');
    updateCurrentCoords(null, null);
    
    appState.currentRoom = null;
    showToast('Location sharing stopped', 'info');
}

function startLocationWatching() {
    const options = {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 1000
    };

    appState.watchId = navigator.geolocation.watchPosition(
        (position) => {
            updateLocationInRoom(appState.currentRoom, position.coords.latitude, position.coords.longitude);
            updateLocationMarker(appState.currentRoom, position.coords.latitude, position.coords.longitude);
            updateCurrentCoords(position.coords.latitude, position.coords.longitude);
        },
        (error) => {
            console.error('Location watch error:', error);
            showToast('Location update failed', 'warning');
        },
        options
    );
}

// Location tracking functions
function connectToRoom() {
    const roomId = elements.roomIdInput.value.trim().toUpperCase();
    
    if (!roomId || roomId.length !== 6) {
        showToast('Please enter a valid 6-digit room ID', 'error');
        return;
    }
    
    setButtonLoading(elements.connectBtn, true);
    updateConnectionStatus('Connecting...');
    
    setTimeout(() => {
        const rooms = JSON.parse(localStorage.getItem('locationRooms') || '{}');
        
        if (rooms[roomId]) {
            // Successfully connected
            appState.isTracking = true;
            appState.currentRoom = roomId;
            
            elements.connectBtn.classList.add('hidden');
            elements.disconnectBtn.classList.remove('hidden');
            elements.trackingInfo.classList.remove('hidden');
            
            updateConnectionStatus('Connected');
            
            // Start tracking updates
            startTrackingUpdates(roomId);
            
            showToast(`Connected to room ${roomId}`, 'success');
        } else {
            // Room not found - provide specific feedback
            updateConnectionStatus('Failed');
            showToast(`Room ${roomId} not found. Try DEMO123 for testing or ask someone to share their room ID.`, 'error');
            setTimeout(() => updateConnectionStatus('Disconnected'), 3000);
        }
        
        setButtonLoading(elements.connectBtn, false);
    }, 1500); // Simulate network delay
}

function disconnectFromRoom() {
    appState.isTracking = false;
    
    if (appState.updateInterval) {
        clearInterval(appState.updateInterval);
        appState.updateInterval = null;
    }
    
    if (appState.currentRoom) {
        removeMarker(appState.currentRoom);
    }
    
    elements.connectBtn.classList.remove('hidden');
    elements.disconnectBtn.classList.add('hidden');
    elements.trackingInfo.classList.add('hidden');
    elements.roomIdInput.value = '';
    
    updateConnectionStatus('Disconnected');
    updateTrackedCoords(null, null);
    updateLastUpdate(null);
    
    appState.currentRoom = null;
    showToast('Disconnected from room', 'info');
}

function startTrackingUpdates(roomId) {
    // Update immediately
    updateTrackedLocation(roomId);
    
    // Then update every 2 seconds
    appState.updateInterval = setInterval(() => {
        updateTrackedLocation(roomId);
    }, 2000);
}

function updateTrackedLocation(roomId) {
    const rooms = JSON.parse(localStorage.getItem('locationRooms') || '{}');
    const room = rooms[roomId];
    
    if (room) {
        updateLocationMarker(roomId, room.lat, room.lng);
        updateTrackedCoords(room.lat, room.lng);
        updateLastUpdate(new Date());
        
        // Update map view
        appState.map.setView([room.lat, room.lng], config.mapConfig.defaultZoom);
        
        // Simulate slight location changes for demo room
        if (roomId === 'DEMO123') {
            simulateLocationChanges(roomId);
        }
    } else {
        // Room no longer exists
        showToast('Room no longer active', 'warning');
        disconnectFromRoom();
    }
}

function simulateLocationChanges(roomId) {
    const rooms = JSON.parse(localStorage.getItem('locationRooms') || '{}');
    if (rooms[roomId]) {
        // Add small random movement to demo location
        const variation = 0.001; // Small movement
        rooms[roomId].lat += (Math.random() - 0.5) * variation;
        rooms[roomId].lng += (Math.random() - 0.5) * variation;
        rooms[roomId].timestamp = new Date().toISOString();
        localStorage.setItem('locationRooms', JSON.stringify(rooms));
    }
}

// Room management functions
function generateRoomId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = '';
    for (let i = 0; i < 6; i++) {
        result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
}

function createRoom(roomId, lat, lng) {
    const rooms = JSON.parse(localStorage.getItem('locationRooms') || '{}');
    rooms[roomId] = {
        lat: lat,
        lng: lng,
        timestamp: new Date().toISOString(),
        viewers: 0
    };
    localStorage.setItem('locationRooms', JSON.stringify(rooms));
    updateViewerCount(0);
}

function updateLocationInRoom(roomId, lat, lng) {
    const rooms = JSON.parse(localStorage.getItem('locationRooms') || '{}');
    if (rooms[roomId]) {
        rooms[roomId].lat = lat;
        rooms[roomId].lng = lng;
        rooms[roomId].timestamp = new Date().toISOString();
        localStorage.setItem('locationRooms', JSON.stringify(rooms));
    }
}

function removeRoom(roomId) {
    const rooms = JSON.parse(localStorage.getItem('locationRooms') || '{}');
    if (roomId !== 'DEMO123') { // Keep demo room for testing
        delete rooms[roomId];
        localStorage.setItem('locationRooms', JSON.stringify(rooms));
    }
}

// Map functions
function addLocationMarker(lat, lng, type, title) {
    const markerId = appState.currentRoom || 'tracking';
    
    // Create custom icon
    const icon = L.divIcon({
        className: `location-marker ${type}`,
        html: type === 'sharing' ? '📍' : '🎯',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
    });
    
    const marker = L.marker([lat, lng], { icon }).addTo(appState.map);
    marker.bindPopup(title);
    
    appState.markers[markerId] = marker;
    appState.map.setView([lat, lng], config.mapConfig.defaultZoom);
    updateMapStatus('Location Active');
}

function updateLocationMarker(markerId, lat, lng) {
    if (appState.markers[markerId]) {
        appState.markers[markerId].setLatLng([lat, lng]);
    } else if (appState.isTracking) {
        addLocationMarker(lat, lng, 'tracking', 'Tracked Location');
    }
}

function removeMarker(markerId) {
    if (appState.markers[markerId]) {
        appState.map.removeLayer(appState.markers[markerId]);
        delete appState.markers[markerId];
        if (Object.keys(appState.markers).length === 0) {
            updateMapStatus('Ready');
        }
    }
}

// UI update functions
function updatePermissionStatus(status) {
    const statusMap = {
        'Not Requested': 'info',
        'Requesting...': 'warning',
        'Granted': 'success',
        'Denied': 'error'
    };
    
    elements.permissionStatus.textContent = status;
    elements.permissionStatus.className = `status status--${statusMap[status]}`;
}

function updateSharingStatus(status) {
    const statusMap = {
        'Inactive': 'info',
        'Active': 'success',
        'Error': 'error'
    };
    
    elements.sharingStatus.textContent = status;
    elements.sharingStatus.className = `status status--${statusMap[status]}`;
}

function updateConnectionStatus(status) {
    const statusMap = {
        'Disconnected': 'info',
        'Connecting...': 'warning',
        'Connected': 'success',
        'Failed': 'error'
    };
    
    elements.connectionStatus.textContent = status;
    elements.connectionStatus.className = `status status--${statusMap[status]}`;
}

function updateMapStatus(status) {
    elements.mapStatus.textContent = status;
    elements.mapStatus.className = `status status--${status === 'Ready' ? 'info' : 'success'}`;
}

function updateViewerCount(count) {
    elements.viewerCount.textContent = count;
}

function updateCurrentCoords(lat, lng) {
    if (lat && lng) {
        elements.currentCoords.textContent = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    } else {
        elements.currentCoords.textContent = 'Waiting for location...';
    }
}

function updateTrackedCoords(lat, lng) {
    if (lat && lng) {
        elements.trackedCoords.textContent = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    } else {
        elements.trackedCoords.textContent = 'No location data';
    }
}

function updateLastUpdate(timestamp) {
    if (timestamp) {
        elements.lastUpdate.textContent = timestamp.toLocaleTimeString();
    } else {
        elements.lastUpdate.textContent = 'Never';
    }
}

// Utility functions
function getCurrentPosition() {
    return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 60000
        });
    });
}

function handleLocationError(error) {
    let message = config.errorMessages.locationUnavailable;
    
    switch (error.code) {
        case error.PERMISSION_DENIED:
            message = config.errorMessages.locationDenied;
            break;
        case error.POSITION_UNAVAILABLE:
            message = config.errorMessages.locationUnavailable;
            break;
        case error.TIMEOUT:
            message = 'Location request timed out. Please try again.';
            break;
        default:
            message = error.message || config.errorMessages.connectionFailed;
            break;
    }
    
    showToast(message, 'error');
}

function setButtonLoading(button, loading) {
    if (loading) {
        button.classList.add('loading');
        button.disabled = true;
    } else {
        button.classList.remove('loading');
        button.disabled = false;
    }
}

function validateRoomInput() {
    const value = elements.roomIdInput.value.trim().toUpperCase();
    elements.roomIdInput.value = value;
    
    const isValid = value.length === 6 && /^[A-Z0-9]+$/.test(value);
    elements.connectBtn.disabled = !isValid;
}

function copyRoomId() {
    elements.roomIdDisplay.select();
    document.execCommand('copy');
    showToast('Room ID copied to clipboard', 'success');
}

// Toast notification system
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;
    
    const icon = {
        success: '✅',
        error: '❌',
        warning: '⚠️',
        info: 'ℹ️'
    };
    
    toast.innerHTML = `<span>${icon[type]}</span><span>${message}</span>`;
    elements.toastContainer.appendChild(toast);
    
    // Auto remove after 4 seconds
    setTimeout(() => {
        toast.classList.add('removing');
        setTimeout(() => {
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        }, 300);
    }, 4000);
}

// Cleanup on page unload
window.addEventListener('beforeunload', () => {
    if (appState.isSharing && appState.currentRoom) {
        removeRoom(appState.currentRoom);
    }
});