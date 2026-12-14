//! NOT LOADED BY ANY PAGE ANYMORE: the site is responsive now.
//? Kept for the future easter egg. It used to send phones to the old mobile warning page,
//? which now lives at pages/easter-egg.html. Add <script src="../static/js/checkForMobile.js"></script>
//? to a page's <head> to turn the redirect back on.
function isMobileDevice() {
    return /Mobi|Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

if (isMobileDevice()) {
    console.log("User is on a mobile device");
    window.location.href = 'easter-egg.html';
} else {
    console.log("User is on a desktop device");
}