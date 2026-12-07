// SHA-256 hash of the admin password "Admin123#" (the real password is not stored)
const ADMIN_USER = "admin";
const ADMIN_PASSWORD_HASH = "3319767b84a08dffb6af200f0b3e3361e09eb2a665837a7c8d63ef42841975c9";

// Turns any text into a SHA-256 hash (uses the CryptoJS library)
function sha256(text) {
    return CryptoJS.SHA256(text).toString();
}

// Save the admin login details (hashed) in the IndexedDB "settings" store
async function saveAdmin() {
    await setSetting("adminUser", ADMIN_USER);
    await setSetting("adminPasswordHash", ADMIN_PASSWORD_HASH);
}
const adminSaved = saveAdmin();

async function validation() {
    let username = document.getElementById("username").value;
    let password = document.getElementById("password").value;
    let output = document.getElementById('output');

    if ((username === "") || (password === "")) {
        output.textContent = "Cannot leave field empty";
        return
    }
    if (!isNaN(username) || !isNaN(password)) {
        output.textContent = "Invalid username or password";
        return
    }

    // hash what the user typed and compare it with the stored hash
    let typedHash = sha256(password);
    let storedUser, storedHash;
    try {
        await adminSaved; // make sure the admin details are in the database
        storedUser = await getSetting("adminUser");
        storedHash = await getSetting("adminPasswordHash");
    } catch (error) {
        output.textContent = "Could not open the database: " + error;
        return
    }
    if ((username != storedUser) || (typedHash != storedHash)) {
        output.textContent = "Incorrect username or password";
        return
    }

    sessionStorage.setItem("loggedIn", "yes");
    window.location.href = "dashboard.html";
}
