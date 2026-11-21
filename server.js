const http = require("http");
const https = require("https");
const fs = require("fs");
const express = require("express");
const path = require("path");
const sqlite3 = require("sqlite3").verbose();

const app = express();
const options = {
    key: fs.readFileSync("key.pem"),
    cert: fs.readFileSync("cert.pem")
};

app.use(express.json());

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

app.post("/api/comments", (req, res) => {
    const { author, content } = req.body;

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