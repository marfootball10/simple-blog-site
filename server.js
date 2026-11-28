const http = require("http");
const https = require("https");
const fs = require("fs");
const express = require("express");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();
const crypto = require("crypto");

const app = express();
const options = {
    key: fs.readFileSync("key.pem"),
    cert: fs.readFileSync("cert.pem")
};

app.use(express.json());

const sessions = new Map();
//60 sekúnd timeout
const SESSION_TIMEOUT = 60 * 1000;

let comments = [];
const db = new sqlite3.Database(path.join(__dirname, "comments.db"));
db.run(
    `CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        author TEXT NOT NULL,
        content TEXT NOT NULL,
        age TEXT NOT NULL
    )`,
    (err) => {
        if (err) {
            console.error("Error creating comments table:", err.message);
        }
    }
);

app.get("/api/comments", (req, res) => {
    db.all("SELECT * FROM comments",
        (err, rows) => {
            if (err) {
                console.error(err)
                
                return res.status(500).json({ error: "Internal server error" });
            }
            res.status(200).json(rows);
        }
    );
});

db.run(`
    CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL
    )
`, (error) => {
    if (error) {
        console.error("Could not create users table:", error);
    }
});

app.post("/api/register", (req, res) => {
    // Krok 0: overenie requestu
    const { username, password } = req.body;

    if (
        typeof username !== "string" ||
        typeof password !== "string" ||
        !username.trim() ||
        !password
    ) {
        return res.status(400).json({
            error: "username and password are required."
        });
    }

    // Krok 1: Overit existenciu uctu a spravnost hesla
    db.run(`INSERT INTO users (username, password) VALUES (?, ?)`,
        [username.trim(), password],
        function (error) {
            if (error) {
                console.error(error);
                return res.status(500).json({
                    error: "Could not register."
                })
            }
            
            const user = {
                id: this.lastID,
                username: username.trim()
            };
            // Krok 2: session token a session
            // 161257923 -> 0xA4FB71
            const token = crypto.randomBytes(32).toString("hex")
            sessions.set(token, {
                userId: user.id,
                username: user.username,
                expires: Date.now() + SESSION_DURATION
            });

            // Krok 3: vrátiť token klientovi
            res.json({
                token: token,
                user: user
            })
        }
    )
})

app.post("/api/login", (req, res) => {
    //Krok 0: Overenie requestu
    const { username, password } = req.body;

    if (
        typeof username !== "string" ||
        typeof password !== "string" ||
        !username.trim() ||
        !password
    ) {
        return res.status(400).json({
            error: "Username and password are required."
        })
    }

    //Krok 1: Overiť existenciu účtu a správnosť hesla
    db.get(`select id, username FROM users
        WHERE username = ? AND password = ?`,
        [username.trim(), password],
        (error, user) => {
            if (error) {
                console.error(error);
                return res.status(500).json({
                    error: "Could not log in."
                })
            }
            if (!user) {
                return res.status(401).json({
                    error: "Invalid username or password."
                })
            }
            //Krok 2: session token and session
            const token = crypto.randomBytes(32).toString("hex")
            sessions.set(token, {
                userID: user.id,
                username: user.username,
                expires: Date.now() + SESSION_TIMEOUT
            })
            //Krok 3: vrátiť token klientovi
            res.json({
                token: token,
                user: user
            })
        }
    )
})

app.use("/api", (req, res, next) => {
    const token = req.headers["x-session-token"]
    const session = sessions.get(token)

    //Overiť či existuje session, a či nevypršal
    if (!session || session. expires <= Date.now()) {
        sessions.delete(token)

        return res.status(401).json({
            error: "Invalid or expired session."
        })
    }
    //Aktualizovať session
    session.expires = Date.now() + SESSION_TIMEOUT
    req.username = session.username
    next()
})

app.post("/api/logout", (req, res) => {
    const token = req.headers["x-session-token"]
    token.delete(token)
    res.sendStatus(200)
})

app.post("/api/comments", (req, res) => {
    const { content } = req.body;
    const author = req.username

    if (
        typeof author !== "string" ||
        typeof content !== "string" ||
        !author.trim() ||
        !content.trim()
    ) {
        return res.status(400).json({
            error: "Author and comment are required."
        });
    }

    const age = new Date().toISOString();

    db.run(
        `INSERT INTO comments (author, content, age)
        VALUES (?, ?, ?)`, [author.trim(), content.trim(), age],
        (err) => {
            if (err) {
                console.error(err);
                return res.status(500).json({ error: "Internal server error" });
            }
            res.status(201).json({message: "Comment saved."});
        }
    );
});

const httpApp = express();
httpApp.use((req, res) => {
    res.redirect("https://localhost:8443" + req.url);
});

http.createServer(httpApp).listen(8000, () => {
    console.log("HTTP server running on port 8000");
});

app.use(express.static(path.join(__dirname, "public")));

app.use((req, res) => {
    res.status(404).type('text').send('Not found!')
});

https.createServer(options, app).listen(8443, () => {
    console.log("HTTPS server running on port 8443");
});