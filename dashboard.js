// ================= SETTINGS =================
// Which ThingSpeak field holds which event. Change these to match your channel.
const DOOR_FIELD = "field1";    // 1 = resident scanned RFID and entered their room
const FALL_FIELD = "field2";    // 1 = fall detected (wearer did NOT cancel it)
const REQUEST_FIELD = "field3"; // 1 = resident pressed the help button

const CHECK_SECONDS = 2;        // how often we check ThingSpeak for a new entry


// ================= GLOBAL VARIABLES =================
let residents = [];      // list of residents (from localStorage)
let logs = {};           // logs[residentId] = list of log entries
let selectedId = null;   // which resident is open in the logs panel
let lastEntryIds = {};   // lastEntryIds[residentId] = newest ThingSpeak entry id we have loaded
let checking = false;    // true while a check is running, so checks never overlap


// ================= SHA-256 HASH =================
// Turns any text into a 64-character SHA-256 hash using the CryptoJS library
function sha256(text) {
    return CryptoJS.SHA256(text).toString();
}


// ================= DUMMY DATABASE (ONE RESIDENT) =================
// Saved in localStorage. Private details are stored as SHA-256 hashes.
// Name and room are kept readable so the admin can see who is who.
function createDummyDatabase() {
    if (localStorage.getItem("residents") !== null) {
        return; // database already exists
    }

    const resident = {
        id: 1,
        name: "John Smith",
        room: "101",
        channelId: "3572905",           // this resident's ThingSpeak channel
        readKey: "MMFQU4LO8M477D9V",   // put your ThingSpeak READ  key here
        rfidHash: sha256("A1B2C3D4"),       // RFID card UID
        dobHash: sha256("1945-03-12"),      // date of birth
        phoneHash: sha256("07123456789")    // emergency contact number
    };

    localStorage.setItem("residents", JSON.stringify([resident]));
}


// ================= READ DATA FROM THINGSPEAK =================
// Small, fast request: only the newest entry's id (0 if the channel is empty)
async function getLastEntryId(resident) {
    const url = "https://api.thingspeak.com/channels/" + resident.channelId +
                "/feeds/last.json?api_key=" + resident.readKey;
    const response = await fetch(url, { cache: "no-store" });
    const data = await response.json();
    return (data && data.entry_id) ? data.entry_id : 0;
}

// Full request: the last 100 entries (only used when something new has arrived)
async function getFeeds(resident) {
    const url = "https://api.thingspeak.com/channels/" + resident.channelId +
                "/feeds.json?api_key=" + resident.readKey + "&results=100";
    const response = await fetch(url, { cache: "no-store" });
    const data = await response.json();
    return data.feeds;
}

// Turn ThingSpeak rows into simple log entries
function feedsToLogs(resident, feeds) {
    const clearedBefore = Number(localStorage.getItem("clearedBefore_" + resident.id) || 0);
    const list = [];
    for (const feed of feeds) {
        if (feed.entry_id <= clearedBefore) continue;
        const time = new Date(feed.created_at).toLocaleString();
        const key = resident.channelId + "-" + feed.entry_id; // unique id for this row

        if (feed[DOOR_FIELD] == "1") {
            list.push({ key: key, entry: feed.entry_id, time: time, type: "Entered room" });
        }
        if (feed[FALL_FIELD] == "1") {
            list.push({ key: key, entry: feed.entry_id, time: time, type: "Fall detected" });
        }
        if (feed[REQUEST_FIELD] == "1") {
            list.push({ key: key, entry: feed.entry_id, time: time, type: "Help request" });
        }
    }
    return list;
}


// ================= ANSWERED REQUESTS =================
// ThingSpeak cannot store "answered", so we keep a list in localStorage
function getAnswered() {
    return JSON.parse(localStorage.getItem("answered") || "[]");
}

function isAnswered(key) {
    return getAnswered().includes(key);
}

function markAnswered(key) {
    const answered = getAnswered();
    answered.push(key);
    localStorage.setItem("answered", JSON.stringify(answered));
    showEverything();
}

// ================= CLEAR LOGS =================
// Clears the logs of the resident that is currently selected
function clearLogs() {
    if (selectedId === null) {
        alert("Click a resident first.");
        return;
    }
    if (!confirm("Clear all logs for this resident? New events will still appear.")) {
        return;
    }

    const resident = residents.find(r => r.id === selectedId);
    const newest = lastEntryIds[selectedId];

    if (newest) {
        localStorage.setItem("clearedBefore_" + selectedId, newest);
    }
    logs[selectedId] = [];

    // forget "answered" flags that belonged to this resident's old entries
    const answered = getAnswered().filter(k => !k.startsWith(resident.channelId + "-"));
    localStorage.setItem("answered", JSON.stringify(answered));

    showEverything();
}


// ================= ALERTS =================
// Only alert for rows newer than the last one we have already seen
function checkForAlerts(resident, list) {
    const lastSeenKey = "lastSeen_" + resident.id;
    const lastSeen = localStorage.getItem(lastSeenKey);

    let newest = 0;
    for (const log of list) {
        if (log.entry > newest) newest = log.entry;

        // first time ever opening the dashboard: don't alert old history
        if (lastSeen !== null && log.entry > Number(lastSeen)) {
            if (log.type === "Fall detected") {
                addAlert("FALL DETECTED: " + resident.name + " (Room " + resident.room + ") at " + log.time);
            }
            if (log.type === "Help request") {
                addAlert("HELP REQUEST: " + resident.name + " (Room " + resident.room + ") at " + log.time);
            }
        }
    }

    if (newest > 0) {
        localStorage.setItem(lastSeenKey, newest);
    }
}

// Show the message in the alert box on the dashboard
function addAlert(message) {
    document.getElementById("alertBox").style.display = "block";
    const p = document.createElement("p");
    p.textContent = message;
    document.getElementById("alertList").appendChild(p);
}

function clearAlerts() {
    document.getElementById("alertList").innerHTML = "";
    document.getElementById("alertBox").style.display = "none";
}


// ================= SHOW TABLES =================
function showResidentsTable() {
    const table = document.getElementById("residentsTable");
    table.innerHTML = "";

    for (const r of residents) {
        const list = logs[r.id] || [];
        const openRequests = list.filter(l => l.type === "Help request" && !isAnswered(l.key)).length;
        const lastEvent = list.length > 0 ? list[list.length - 1].type + " - " + list[list.length - 1].time : "None";

        const row = document.createElement("tr");
        row.className = "clickable";
        row.onclick = function () { selectResident(r.id); };
        row.innerHTML = "<td>" + r.name + "</td><td>" + r.room + "</td><td>" +
                        openRequests + "</td><td>" + lastEvent + "</td>";
        table.appendChild(row);
    }
}

function selectResident(id) {
    selectedId = id;
    showResidentLogs();
}

function showResidentLogs() {
    const table = document.getElementById("logsTable");
    table.innerHTML = "";
    if (selectedId === null) return;

    const resident = residents.find(r => r.id === selectedId);
    document.getElementById("logsTitle").textContent = "Logs: " + resident.name + " (Room " + resident.room + ")";

    const list = (logs[selectedId] || []).slice().reverse(); // newest first
    for (const log of list) {
        let status = "-";
        if (log.type === "Help request") {
            status = isAnswered(log.key) ? "Answered" : "NOT answered";
        }
        const row = document.createElement("tr");
        row.innerHTML = "<td>" + log.time + "</td><td>" + log.type + "</td><td>" + status + "</td>";
        table.appendChild(row);
    }
}

function showRequestsTable() {
    const table = document.getElementById("requestsTable");
    table.innerHTML = "";

    for (const r of residents) {
        const requests = (logs[r.id] || []).filter(l => l.type === "Help request").reverse();
        for (const req of requests) {
            const answered = isAnswered(req.key);
            const row = document.createElement("tr");
            row.innerHTML = "<td>" + req.time + "</td><td>" + r.name + "</td><td>" + r.room + "</td>" +
                            "<td>" + (answered ? "Answered" : "NOT answered") + "</td>" +
                            "<td>" + (answered ? "" : "<button onclick=\"markAnswered('" + req.key + "')\">Mark answered</button>") + "</td>";
            table.appendChild(row);
        }
    }
}

function showEverything() {
    showResidentsTable();
    showResidentLogs();
    showRequestsTable();
}


// ================= MAIN LOOP =================
async function refresh() {
    if (checking) return; // previous check still running
    checking = true;
    let changed = false;

    for (const r of residents) {
        try {
            // only download the full history when ThingSpeak has a new entry
            const latest = await getLastEntryId(r);
            if (latest !== lastEntryIds[r.id]) {
                const feeds = await getFeeds(r);
                logs[r.id] = feedsToLogs(r, feeds);
                checkForAlerts(r, logs[r.id]);
                lastEntryIds[r.id] = latest;
                changed = true;
            }
            document.getElementById("status").textContent = "";
        } catch (error) {
            document.getElementById("status").textContent = "Could not read ThingSpeak: " + error;
        }
    }

    if (changed) showEverything();
    checking = false;
}

window.onload = function () {
    // only allow access after logging in
    if (sessionStorage.getItem("loggedIn") !== "yes") {
        window.location.href = "login.html";
        return;
    }

    createDummyDatabase();
    residents = JSON.parse(localStorage.getItem("residents"));

    showEverything(); // show the residents straight away, before any data arrives
    refresh();
    setInterval(refresh, CHECK_SECONDS * 1000);
};
