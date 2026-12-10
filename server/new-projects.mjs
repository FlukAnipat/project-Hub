export const newProjectPresets = {
  shwe_flash: { name: 'Shwe Flash', description: 'ฝึกภาษาจีนด้วยแฟลชการ์ด คำศัพท์ HSK เสียงอ่าน และการฝึกออกเสียง', category: 'Education', color: 'rose', tags: ['Flutter', 'Dart', 'HSK'], projectType: 'mobile' },
  bedscale: { name: 'BedScale', description: 'แอปเชื่อมต่อเตียงชั่งน้ำหนักผ่าน Bluetooth พร้อมเว็บตัวอย่างและไฟล์ติดตั้ง Android', category: 'Health & IoT', color: 'blue', tags: ['Flutter', 'Android', 'Bluetooth', 'IoT'], projectType: 'mobile' },
  'fall-detection': { name: 'Fall Detection', description: 'แดชบอร์ดติดตามเซนเซอร์ตรวจจับการล้ม สำหรับดูสถานะและข้อมูลจากอุปกรณ์ IoT', category: 'Health & IoT', color: 'peach', tags: ['ESP32', 'MQTT', 'IoT', 'JavaScript'] },
}

export function candidateInput(item) {
  return {
    name: item.name, directory: item.directory, tags: item.tags, script: item.scripts.includes('dev') ? 'dev' : 'preview',
    artifactPath: item.artifactPath || '', ...newProjectPresets[item.packageName],
  }
}
