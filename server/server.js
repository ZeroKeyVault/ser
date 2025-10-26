const express = require('express');
const cors = require('cors');
const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS for local file access
app.use(cors({
    origin: 'null', // Allows file:// protocol
    credentials: true
}));

app.use(express.json({ limit: '10mb' }));

// In-memory storage (no persistence)
const messages = [];
const users = [];

// Helper function to clean up old data
function cleanOldData() {
    const now = Date.now();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours
    
    // Remove messages older than 24 hours
    const initialLength = messages.length;
    for (let i = messages.length - 1; i >= 0; i--) {
        if (now - messages[i].timestamp > maxAge) {
            messages.splice(i, 1);
        }
    }
    
    // Remove inactive users
    for (let i = users.length - 1; i >= 0; i--) {
        if (now - users[i].lastActive > maxAge) {
            users.splice(i, 1);
        }
    }
    
    if (initialLength !== messages.length) {
        console.log(`Cleaned up ${initialLength - messages.length} old messages`);
    }
}

// Clean up old data every hour
setInterval(cleanOldData, 60 * 60 * 1000);

// Register new user
app.post('/api/register-user', (req, res) => {
    try {
        const { hash } = req.body;
        
        if (!hash || typeof hash !== 'string') {
            return res.status(400).json({ error: 'Invalid hash' });
        }
        
        // Update user last active time
        const existingUser = users.find(u => u.hash === hash);
        if (existingUser) {
            existingUser.lastActive = Date.now();
        } else {
            users.push({
                hash: hash,
                lastActive: Date.now(),
                registeredAt: Date.now()
            });
        }
        
        res.json({ success: true });
    } catch (error) {
        console.error('Register user error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Send message
app.post('/api/send-message', (req, res) => {
    try {
        const { hash, encryptedData, timestamp, recipientType } = req.body;
        
        if (!hash || !encryptedData || !timestamp) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        const message = {
            hash: hash,
            encryptedData: encryptedData,
            timestamp: timestamp,
            recipientType: recipientType || 'journalist',
            receivedAt: Date.now()
        };
        
        messages.push(message);
        
        // Update user activity
        const user = users.find(u => u.hash === hash);
        if (user) {
            user.lastActive = Date.now();
        }
        
        res.json({ success: true, messageId: messages.length - 1 });
        console.log(`Message received from ${hash.substring(0, 8)}...`);
    } catch (error) {
        console.error('Send message error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Send file chunk
app.post('/api/send-chunk', (req, res) => {
    try {
        const { hash, chunkData, chunkIndex, totalChunks, fileId, encryptedData } = req.body;
        
        if (!hash || !chunkData || chunkIndex === undefined) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        
        const chunk = {
            hash: hash,
            chunkData: chunkData,
            chunkIndex: chunkIndex,
            totalChunks: totalChunks,
            fileId: fileId,
            encryptedData: encryptedData,
            timestamp: Date.now()
        };
        
        messages.push(chunk);
        
        res.json({ success: true, messageId: messages.length - 1 });
        console.log(`Chunk ${chunkIndex + 1}/${totalChunks} received from ${hash.substring(0, 8)}...`);
    } catch (error) {
        console.error('Send chunk error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Get messages for journalist or user
app.get('/api/get-messages/:userType', (req, res) => {
    try {
        const { userType } = req.params;
        const { since } = req.query;
        
        let filteredMessages = messages;
        
        // Filter by timestamp if provided
        if (since) {
            const sinceTimestamp = parseInt(since);
            filteredMessages = messages.filter(m => m.receivedAt > sinceTimestamp || m.timestamp > sinceTimestamp);
        }
        
        res.json({ 
            messages: filteredMessages,
            total: filteredMessages.length,
            timestamp: Date.now()
        });
    } catch (error) {
        console.error('Get messages error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Nuke user data
app.post('/api/nuke-user', (req, res) => {
    try {
        const { hash } = req.body;
        
        if (!hash || typeof hash !== 'string') {
            return res.status(400).json({ error: 'Invalid hash' });
        }
        
        // Remove all messages from this user
        const initialLength = messages.length;
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].hash === hash) {
                messages.splice(i, 1);
            }
        }
        
        // Remove user
        const userIndex = users.findIndex(u => u.hash === hash);
        if (userIndex !== -1) {
            users.splice(userIndex, 1);
        }
        
        const deletedMessages = initialLength - messages.length;
        res.json({ 
            success: true, 
            deletedMessages: deletedMessages 
        });
        
        console.log(`Nuked user ${hash.substring(0, 8)}... (${deletedMessages} messages)`);
    } catch (error) {
        console.error('Nuke user error:', error);
        res.status(500).json({ error: 'Server error' });
    }
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ 
        status: 'ok', 
        activeUsers: users.length,
        messageCount: messages.length,
        uptime: process.uptime()
    });
});

app.listen(PORT, () => {
    console.log(`The Line server running on port ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log('Ready to receive messages...');
});

