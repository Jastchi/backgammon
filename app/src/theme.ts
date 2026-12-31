// Ink, paper and coral. The board is the only rich surface; everything around it stays quiet.
export const color = {
  paper: '#F4F5F5',
  card: '#FFFFFF',
  ink: '#17212B',
  dim: '#5F6D79', // 4.9:1 on paper
  line: '#DFE3E6',
  press: '#E9ECEE',
  track: '#CFD6DB', // empty part of sliders and switches
  coral: '#C9452A', // text-safe coral; the checkers use board.them
  coralSoft: '#FBE9E4',
  amber: '#F6C75A', // "it is your move", selection
  green: '#2E8B62', // online
  greenSoft: '#DDF1E7',
  greenText: '#1F6B4A', // 5.5:1 on greenSoft
  dimText: '#55626D', // dim on `press`: 5.3:1
  scrim: 'rgba(16,24,32,0.45)',
};

/** You always play ivory on your own screen; your opponent is always coral. */
export const board = {
  frame: '#17232F',
  field: '#213140',
  pointDark: '#31485C',
  pointLight: '#58748A',
  label: '#7F95A6',
  you: { top: '#FBF8F1', bottom: '#E9E3D6', edge: '#C4BBA8' },
  them: { top: '#E4603F', bottom: '#D24F30', edge: '#A03619' },
  die: '#FBF8F1',
  pip: '#17232F',
  hint: '#F6C75A',
  /** The way of a checker that was hit. Redder than their checkers. */
  hit: '#FF2D55',
};

export const font = {
  regular: 'HankenGrotesk_400Regular',
  medium: 'HankenGrotesk_500Medium',
  semibold: 'HankenGrotesk_600SemiBold',
  bold: 'HankenGrotesk_700Bold',
};

/** 4-point spacing. Screens use `gutter` left and right. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 40, gutter: 20 };
export const radius = { control: 14, card: 18, sheet: 26 };
/** Phone-sized column on tablets and the web. */
export const maxColumn = 480;
