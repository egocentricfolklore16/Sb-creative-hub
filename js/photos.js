/* YOUR PHOTOS
   1. Put the picture files in the folder  assets/photos/
   2. Add a line below, copying the pattern of the others.

   hero:     pos says which part to keep in view when the screen is cropped: across, then down.
   gallery:  cat must be 'opening' or 'workspace'.  home: true also shows it under "In focus" on the home page (use 5).
             The first of those is the large one; text is the sentence beside it.
             After changing these, run  node build.js
             For a video, give the .mp4 as video and a still picture as src. */

window.PHOTOS = {
  hero: [
    { src: 'assets/photos/hero-1.webp', pos: '50% 20%' },
    { src: 'assets/photos/hero-2.webp', pos: '40% 10%' },
    { src: 'assets/photos/hero-3.webp', pos: '55% 10%' },
    { src: 'assets/photos/hero-4.webp', pos: '60% 30%' },
    { src: 'assets/photos/hero-5.webp', pos: '40% 60%' },
  ],
  gallery: [
    { src: 'assets/photos/opening-01.webp', cat: 'opening', caption: 'Opening day at the hub', home: true,
      text: 'The team and guests cut the ribbon, heard a few words and looked round the rooms. See the day in pictures.' },
    { src: 'assets/photos/workspace-01.webp', cat: 'workspace', caption: 'In the podcast studio', home: true },
    { src: 'assets/photos/hub-film.webp', video: 'assets/photos/hub-film.mp4', cat: 'opening', caption: 'The hub in 44 seconds' },
    { src: 'assets/photos/opening-02.webp', cat: 'opening', caption: 'The ribbon on the door' },
    { src: 'assets/photos/opening-03.webp', cat: 'opening', caption: 'Cutting the ribbon', home: true },
    { src: 'assets/photos/workspace-02.webp', cat: 'workspace', caption: 'The workspace', home: true },
    { src: 'assets/photos/workspace-03.webp', cat: 'workspace', caption: 'On the microphone' },
    { src: 'assets/photos/opening-04.webp', cat: 'opening', caption: 'At the door' },
    { src: 'assets/photos/opening-05.webp', cat: 'opening', caption: 'Gathering outside' },
    { src: 'assets/photos/workspace-tour.webp', video: 'assets/photos/workspace-tour.mp4', cat: 'workspace', caption: 'A look around', home: true },
    { src: 'assets/photos/opening-06.webp', cat: 'opening', caption: 'All smiles inside' },
    { src: 'assets/photos/opening-07.webp', cat: 'opening', caption: 'Around the laptops' },
    { src: 'assets/photos/workspace-04.webp', cat: 'workspace', caption: 'Recording a conversation' },
    { src: 'assets/photos/workspace-05.webp', cat: 'workspace', caption: 'Desks for practice' },
    { src: 'assets/photos/opening-08.webp', cat: 'opening', caption: 'With our guests' },
    { src: 'assets/photos/opening-09.webp', cat: 'opening', caption: 'Guests at the opening' },
    { src: 'assets/photos/workspace-learning.webp', video: 'assets/photos/workspace-learning.mp4', cat: 'workspace', caption: 'Working together' },
    { src: 'assets/photos/workspace-06.webp', cat: 'workspace', caption: 'Podcast studio' },
    { src: 'assets/photos/opening-10.webp', cat: 'opening', caption: 'Speaking to guests' },
    { src: 'assets/photos/opening-11.webp', cat: 'opening', caption: 'A word of thanks' },
    { src: 'assets/photos/workspace-07.webp', cat: 'workspace', caption: 'A comfortable corner' },
    { src: 'assets/photos/workspace-08.webp', cat: 'workspace', caption: 'Ready to record' },
    { src: 'assets/photos/opening-12.webp', cat: 'opening', caption: 'Celebrating with us' },
    { src: 'assets/photos/workspace-09.webp', cat: 'workspace', caption: 'Room to work' },
  ],
};
