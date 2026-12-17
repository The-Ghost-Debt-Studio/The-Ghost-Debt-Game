# README images

Pictures shown in the repository README and the organization profile.

- `banner.jpg`: the current logo (`public/assets/ui/welcome-title.webp`) over the title-screen room (`public/assets/ui/welcome-room.webp`). Edit `banner.html`, then render it at 2× from the repository root:

  ```bash
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=2 --window-size=1280,480 --screenshot="$PWD/banner.png" "file://$PWD/docs/readme/banner.html"
  ```

  and save it as a 1920-pixel-wide JPEG.

- `ep1-*.jpg`, `ep2-*.jpg`: frames from the development build (December 17, 2026), taken from the game canvas without the interface: Ultra preset for Episode 1, High for Episode 2.
