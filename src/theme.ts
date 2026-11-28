import { createDarkTheme, createLightTheme, type BrandVariants } from '@fluentui/react-components';

const crowbarBrand: BrandVariants = {
  10: '#280b00',
  20: '#3d1200',
  30: '#571a00',
  40: '#722200',
  50: '#8d2d00',
  60: '#aa3900',
  70: '#b43d00',
  80: '#c44800',
  90: '#dc5207',
  100: '#f35a0e',
  110: '#ff8e5a',
  120: '#ffa77d',
  130: '#ffc09e',
  140: '#ffd5be',
  150: '#ffe7da',
  160: '#fff4ec'
};

export const lightTheme = createLightTheme(crowbarBrand);
export const darkTheme = {
  ...createDarkTheme(crowbarBrand),
  colorNeutralBackground1: '#1d2532',
  colorNeutralBackground2: '#131a24',
  colorNeutralBackground3: '#273243',
  colorNeutralBackground4: '#303c4d',
  colorNeutralStroke1: '#485668',
  colorNeutralStroke2: '#344254',
  colorNeutralForeground1: '#f4f5ef',
  colorNeutralForeground2: '#ccd5dd',
  colorNeutralForeground3: '#a6b3c2'
};
