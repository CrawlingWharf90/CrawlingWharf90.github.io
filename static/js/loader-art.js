//* =========================================
//*  LOADER-ART.JS - ASCII frames flashed by the loading screen
//*  (only shown when a page takes longer than a moment to get ready)
//*  Add, remove or redraw frames freely: every frame is just a string.
//* =========================================

const SKULL = String.raw`
              ___________
          .-~~           ~~-.
        .'                   '.
       /                       \
      |    _______   _______    |
      |   /#######\ /#######\   |
      |   \#######/ \#######/   |
      |    '-----'   '-----'    |
       \           ^           /
        '.        /_\        .'
          |  |_|_|_|_|_|_|  |
          |  |_|_|_|_|_|_|  |
           '-.___________.-'
`;

const REAPER = String.raw`
        .---.            ______
       /     \       _.-'      '-.
      / .---. \    .'             \
     | ( o o ) |  /
     |  \ ^ /  | |
      \  '='  /  |
    .-'-------'-.|
   /   |     |   |\
  /  / |     | \ | \
 /__/  |     |  \|__\
       |     |   |
       |     |   |
      /_______\  |
`;

const POP_ART = String.raw`
  . . . . . . . . . . . . . . . . . .
 . . \ | / . . . . . . . . . . . . . .
  . --  *  -- . _______________ . . .
 . . / | \ . . |  SYS_BREACH!  | . . .
  . . . . . . .|_______   _____| . . .
 . . .-""""-. . . . . . \ | . . . . .
  . / .--. .\ . . . . . .\| . . . .
 . | ( @) (@)| . . . . . . . . . . . .
  . |    <   | . . . . . . . . . . .
 . . \ '==' / . . . . . . . . . . . .
  . . '----' . . . . . . . . . . . .
`;

const FRAMES = [SKULL, REAPER, POP_ART].map((f) => f.replace(/^\n/, "").replace(/\n$/, ""));

const STATUS_LINES = [
  "> ESTABLISHING_UPLINK",
  "> BYPASSING_FIREWALL",
  "> DECRYPTING_ASSETS",
  "> INJECTING_PAYLOAD",
  "> SPOOFING_CREDENTIALS",
];

export { FRAMES, STATUS_LINES };
