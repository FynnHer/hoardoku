# Hoardoku's music and sounds

Original music and effects, computed from the notes and settings in these files. No samples or outside material.

    pip install numpy scipy        (ffmpeg with mp3 support is also needed)
    python3 music.py ../pirate-game/audio/music
    python3 sfx.py ../pirate-game/audio/sfx

`music.py` holds the tunes and chords, `sfx.py` the effects, `synth.py` the instruments. The game plays the results with `pirate-game/audio/audio.js`.
