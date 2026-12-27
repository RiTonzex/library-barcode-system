/**
 * ==============================================================================
 * LIBRARY ATTENDANCE SCANNER - ESP32 FIRMWARE (GM805-S + PASSIVE BUZZER + DUAL LED)
 * ==============================================================================
 * หน้าที่:
 *   - รับข้อมูลบาร์โค้ดจาก GM805-S Barcode Scanner ผ่าน UART2 (9600 baud)
 *   - ยิงข้อมูลรหัสนักศึกษาขึ้นเซิร์ฟเวอร์เพื่อถอดรหัสคณะ/สาขา และซิงก์ Google Sheets
 *   - แจ้งเตือนด้วย Passive Buzzer (ใช้ความถี่ tone()) และไฟ LED สองสี (เขียว/แดง)
 *   - มี Offline Retry Queue กรณีเน็ตหลุด (ยิงย้อนหลังทันทีเมื่อเน็ตกลับมา)
 * ==============================================================================
 */

#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// ==============================================================================
// CONFIGURATION (ปรับแก้ตามเครือข่ายของคุณ)
// ==============================================================================
const char* WIFI_SSID       = "PRAPAI2WiFi_2G";
const char* WIFI_PASSWORD   = "0874492810";

// Server API Endpoint (Vercel Serverless)
const char* SERVER_BASE_URL = "https://library-barcode-system.vercel.app";
const char* DEVICE_ID       = "ESP32_LIBRARY_SCANNER_01";

// ==============================================================================
// HARDWARE PIN DEFINITIONS
// ==============================================================================
// 1. GM805-S 1D/2D Barcode Scanner (HardwareSerial UART2)
#define PIN_GM805S_RX    16   // ESP32 RX2 (ต่อกับขา TXD ของ GM805-S)
#define PIN_GM805S_TX    17   // ESP32 TX2 (ต่อกับขา RXD ของ GM805-S)
#define GM805S_BAUD      9600 // ค่าเริ่มต้นจากโรงงานของ GM805-S

// 2. สถานะแจ้งเตือน (LED เขียว + LED แดง + Passive Buzzer)
#define PIN_LED_GREEN    2    // ไฟเขียว: สแกนผ่าน / เชื่อมต่อสำเร็จ (GPIO 2 หรือ Onboard LED)
#define PIN_LED_RED      15   // ไฟแดง: สแกนไม่ผ่าน / เกิดข้อผิดพลาด / รอเน็ต
#define PIN_BUZZER       4    // Passive Buzzer (ขับด้วยสัญญาณความถี่ tone())

// Offline Queue
#define OFFLINE_QUEUE_CAPACITY 50
struct QueuedScan {
    char barcode[24];
};
QueuedScan offlineQueue[OFFLINE_QUEUE_CAPACITY];
int queueHead = 0;
int queueTail = 0;
int queueCount = 0;

unsigned long lastHeartbeatTime = 0;
const unsigned long HEARTBEAT_INTERVAL_MS = 60000;
unsigned long ledOffTime = 0;
bool isLedActive = false;
unsigned long lastWifiCheck = 0;
String lastScannedBarcode = "";
unsigned long lastScannedTime = 0;

void enqueueOfflineScan(const char* code) {
    if (queueCount >= OFFLINE_QUEUE_CAPACITY) {
        queueHead = (queueHead + 1) % OFFLINE_QUEUE_CAPACITY;
        queueCount--;
    }
    strncpy(offlineQueue[queueTail].barcode, code, sizeof(offlineQueue[queueTail].barcode) - 1);
    queueTail = (queueTail + 1) % OFFLINE_QUEUE_CAPACITY;
    queueCount++;
    Serial.printf("[QUEUE] บันทึกออฟไลน์: %s (ค้างส่ง: %d รายการ)\n", code, queueCount);
}

// 🟢 สแกนสำเร็จ: ไฟเขียวติด + Passive Buzzer บี๊บเสียงสูงน่าฟัง (2400 Hz, 90ms)
void triggerSuccess() {
    digitalWrite(PIN_LED_GREEN, HIGH);
    digitalWrite(PIN_LED_RED, LOW);
    isLedActive = true;
    ledOffTime = millis() + 600;

    tone(PIN_BUZZER, 2400, 90);
}

// 🔴 สแกนไม่ผ่าน / รหัสไม่พบ: ไฟแดงติด + Passive Buzzer เสียงทุ้มเตือน ติ๊ด-ติ๊ด (800 Hz สองครั้ง)
void triggerError() {
    digitalWrite(PIN_LED_RED, HIGH);
    digitalWrite(PIN_LED_GREEN, LOW);
    isLedActive = true;
    ledOffTime = millis() + 800;

    tone(PIN_BUZZER, 800, 120);
    delay(150);
    tone(PIN_BUZZER, 800, 120);
}

void connectWifi() {
    if (WiFi.status() == WL_CONNECTED) return;
    Serial.printf("[WIFI] กำลังเชื่อมต่อ %s...", WIFI_SSID);
    digitalWrite(PIN_LED_RED, HIGH);
    digitalWrite(PIN_LED_GREEN, LOW);

    WiFi.mode(WIFI_STA);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    int attempts = 0;
    while (WiFi.status() != WL_CONNECTED && attempts < 20) {
        delay(500);
        Serial.print(".");
        // กะพริบไฟแดงขณะกำลังต่อเน็ต
        digitalWrite(PIN_LED_RED, !digitalRead(PIN_LED_RED));
        attempts++;
    }

    if (WiFi.status() == WL_CONNECTED) {
        digitalWrite(PIN_LED_RED, LOW);
        digitalWrite(PIN_LED_GREEN, HIGH);
        Serial.printf("\n[WIFI] เชื่อมต่อสำเร็จ! IP: %s\n", WiFi.localIP().toString().c_str());

        // เสียง Boot Melody สั้นๆ ต้อนรับ
        tone(PIN_BUZZER, 1800, 80);
        delay(100);
        tone(PIN_BUZZER, 2400, 120);
        delay(300);
        digitalWrite(PIN_LED_GREEN, LOW);
    } else {
        digitalWrite(PIN_LED_RED, HIGH);
        Serial.println("\n[WIFI] ไม่สามารถเชื่อมต่อเน็ตได้ (เข้าสู่โหมดออฟไลน์)");
    }
}

bool sendBarcodeScan(const char* barcode) {
    if (WiFi.status() != WL_CONNECTED) {
        enqueueOfflineScan(barcode);
        triggerSuccess(); // แม้เน็ตหลุด ก็แจ้งเตือนว่าบอร์ดรับรหัสแล้วลงคิว
        return false;
    }

    WiFiClientSecure client;
    client.setInsecure(); // ข้ามการตรวจ SSL Root CA บน ESP32 เพื่อเชื่อมต่อ HTTPS Vercel ได้ทันที

    HTTPClient http;
    String url = String(SERVER_BASE_URL) + "/api/scan";
    if (!http.begin(client, url)) {
        Serial.println("[ERROR] ไม่สามารถเริ่มต้นเชื่อมต่อ HTTPS ได้");
        triggerError();
        return false;
    }
    http.addHeader("Content-Type", "application/json");
    http.setTimeout(10000);

    JsonDocument doc;
    doc["barcode"] = barcode;
    String requestBody;
    serializeJson(doc, requestBody);

    int httpCode = http.POST(requestBody);
    String response = http.getString();
    http.end();

    if (httpCode == 200) {
        if (response.indexOf("\"INVALID\"") >= 0 || response.indexOf("\"REJECTED\"") >= 0) {
            Serial.printf("[INVALID] รหัสไม่ถูกต้อง: %s\n", barcode);
            triggerError();
            return false;
        }
        Serial.printf("[SCAN] บันทึกขึ้นเว็บสำเร็จ: %s\n", barcode);
        triggerSuccess();
        return true;
    } else {
        Serial.printf("[ERROR] สแกนไม่สำเร็จ (HTTP %d, ตอบกลับ: %s)\n", httpCode, response.c_str());
        if (httpCode >= 500 || httpCode == -1) {
            enqueueOfflineScan(barcode);
        }
        triggerError();
        return false;
    }
}

void flushOfflineQueue() {
    if (WiFi.status() != WL_CONNECTED || queueCount == 0) return;
    Serial.printf("[FLUSH] กำลังส่งข้อมูลค้าง %d รายการ...\n", queueCount);

    WiFiClientSecure client;
    client.setInsecure();

    while (queueCount > 0 && WiFi.status() == WL_CONNECTED) {
        QueuedScan scan = offlineQueue[queueHead];
        queueHead = (queueHead + 1) % OFFLINE_QUEUE_CAPACITY;
        queueCount--;

        HTTPClient http;
        String url = String(SERVER_BASE_URL) + "/api/scan";
        if (http.begin(client, url)) {
            http.addHeader("Content-Type", "application/json");
            http.setTimeout(10000);

            JsonDocument doc;
            doc["barcode"] = scan.barcode;
            String requestBody;
            serializeJson(doc, requestBody);
            int code = http.POST(requestBody);
            http.end();
            if (code != 200) {
                Serial.printf("[FLUSH ERROR] HTTP %d\n", code);
                break;
            }
        }
        delay(100);
    }
}

// ตั้งค่า GM805-S ผ่าน UART ให้เปิดไฟแดงเล็งเป้าตลอดเวลา + สแกนต่อเนื่องอัตโนมัติ (Register 0x0000)
void configureGM805SContinuousAiming() {
    while (Serial2.available()) Serial2.read(); // ล้างบัฟเฟอร์เก่า

    // 1. อ่านค่า Register 0x0000 ปัจจุบัน
    const uint8_t readCmd[9] = {0x7E, 0x00, 0x07, 0x01, 0x00, 0x00, 0x01, 0xAB, 0xCD};
    Serial2.write(readCmd, sizeof(readCmd));
    delay(120);

    uint8_t resp[16];
    int idx = 0;
    while (Serial2.available() && idx < (int)sizeof(resp)) {
        resp[idx++] = Serial2.read();
    }

    // ค่าเริ่มต้น (หากอ่านไม่ตอบกลับ ให้ใช้ 0x80 เพื่อให้ไฟส่องสว่างเปิด)
    uint8_t regVal = 0x80;
    if (idx >= 5 && resp[0] == 0x02 && resp[1] == 0x00) {
        regVal = resp[4];
        Serial.printf("[GM805-S] อ่านค่า Register 0x0000 เดิมได้: 0x%02X\n", regVal);
    } else {
        Serial.println("[GM805-S] ไม่พบคำตอบ Read Register (กำลังส่งคำสั่งตั้งค่าไฟแดงตรงๆ... หากยังไม่ติดให้เช็กสลับสาย RX/TX)");
    }

    // 2. ตั้ง Bits[5:4] = 10 (0x20: ไฟแดงเล็งเป้าติดตลอด) และ Bits[1:0] = 10 (0x02: โหมดสแกนต่อเนื่อง)
    regVal = (regVal & ~0x33) | 0x22;

    const uint8_t writeCmd[9] = {0x7E, 0x00, 0x08, 0x01, 0x00, 0x00, regVal, 0xAB, 0xCD};
    Serial2.write(writeCmd, sizeof(writeCmd));
    delay(120);
    while (Serial2.available()) Serial2.read();

    // 3. บังคับ Register 0x000D Bits[1:0] = 00 (ส่งข้อมูลออกสาย UART TTL ไม่ใช่ USB HID)
    const uint8_t read0DCmd[9] = {0x7E, 0x00, 0x07, 0x01, 0x00, 0x0D, 0x01, 0xAB, 0xCD};
    Serial2.write(read0DCmd, sizeof(read0DCmd));
    delay(120);
    uint8_t resp0D[16];
    int idx0D = 0;
    while (Serial2.available() && idx0D < (int)sizeof(resp0D)) {
        resp0D[idx0D++] = Serial2.read();
    }
    uint8_t reg0D = 0x00;
    if (idx0D >= 5 && resp0D[0] == 0x02 && resp0D[1] == 0x00) {
        reg0D = resp0D[4];
        Serial.printf("[GM805-S] อ่านค่า Register 0x000D เดิมได้: 0x%02X\n", reg0D);
    }
    reg0D = reg0D & ~0x03; // Bits[1:0] = 00 -> Serial UART Output
    const uint8_t write0DCmd[9] = {0x7E, 0x00, 0x08, 0x01, 0x00, 0x0D, reg0D, 0xAB, 0xCD};
    Serial2.write(write0DCmd, sizeof(write0DCmd));
    delay(120);
    while (Serial2.available()) Serial2.read();

    // 4. บันทึกค่าทั้งหมดลงหน่วยความจำถาวร (EEPROM)
    const uint8_t saveCmd[9] = {0x7E, 0x00, 0x09, 0x01, 0x00, 0x00, 0x00, 0xAB, 0xCD};
    Serial2.write(saveCmd, sizeof(saveCmd));
    delay(150);
    while (Serial2.available()) Serial2.read();

    Serial.printf("[GM805-S] ตั้งค่าไฟแดง + สแกนต่อเนื่อง + UART Output เรียบร้อย (0x0000=0x%02X, 0x000D=0x%02X)\n", regVal, reg0D);
}

void setup() {
    Serial.begin(115200); // Debug USB Serial Monitor
    delay(500);
    Serial.println("\n--- ระบบสแกนสถิติห้องสมุด (ESP32 + GM805-S) ---");

    // 1. ตั้งค่า GM805-S ผ่าน HardwareSerial (UART2)
    Serial2.begin(GM805S_BAUD, SERIAL_8N1, PIN_GM805S_RX, PIN_GM805S_TX);
    Serial2.setTimeout(50); // ตอบสนองเร็วทันใจ
    Serial.printf("[HARDWARE] GM805-S พร้อมใช้งานที่ %d baud (RX: GPIO %d, TX: GPIO %d)\n", GM805S_BAUD, PIN_GM805S_RX, PIN_GM805S_TX);
    delay(300);
    configureGM805SContinuousAiming();

    // 2. ตั้งค่าไฟ LED และ Passive Buzzer
    pinMode(PIN_LED_GREEN, OUTPUT);
    pinMode(PIN_LED_RED, OUTPUT);
    pinMode(PIN_BUZZER, OUTPUT);
    digitalWrite(PIN_LED_GREEN, LOW);
    digitalWrite(PIN_LED_RED, LOW);
    noTone(PIN_BUZZER);

    // 🔊 [TEST ROUTINE] ทดสอบเสียง Buzzer และไฟ LED ทันทีตอนบูต
    Serial.println("[TEST] กำลังทดสอบเสียง Passive Buzzer (Success Tone 2400Hz)...");
    triggerSuccess();
    delay(1000);

    Serial.println("[TEST] กำลังทดสอบเสียง Passive Buzzer (Error Tone 800Hz x2)...");
    triggerError();
    delay(1000);
    Serial.println("[TEST] ทดสอบเสียงเรียบร้อยแล้ว!");
    Serial.println("👉 คุณสามารถพิมพ์ตัวอักษร 't' ใน Serial Monitor แล้วกด Enter เพื่อเทสเสียงได้ตลอดเวลา");

    // 3. เชื่อมต่อ Wi-Fi
    connectWifi();
}

void loop() {
    unsigned long currentMillis = millis();

    // เช็กเน็ต & ทยอยส่งข้อมูลค้าง
    if (currentMillis - lastWifiCheck > 10000) {
        lastWifiCheck = currentMillis;
        if (WiFi.status() != WL_CONNECTED) {
            connectWifi();
        } else if (queueCount > 0) {
            flushOfflineQueue();
        }
    }

    // ปิดไฟ LED อัตโนมัติเมื่อครบเวลา
    if (isLedActive && currentMillis >= ledOffTime) {
        digitalWrite(PIN_LED_GREEN, LOW);
        digitalWrite(PIN_LED_RED, LOW);
        isLedActive = false;
    }

    // 1. รับค่าจากเครื่องสแกนบาร์โค้ด GM805-S ผ่าน HardwareSerial (Serial2)
    if (Serial2.available()) {
        delay(35); // รอให้ข้อมูลทั้งชุดไหลเข้ามาครบ
        String barcode = "";
        while (Serial2.available()) {
            char c = (char)Serial2.read();
            if (c != '\r' && c != '\n') {
                barcode += c;
            }
        }
        barcode.trim();
        if (barcode.length() > 0) {
            // กันสแกนรหัสเดิมซ้ำรัวๆ ภายใน 2.5 วินาที (โหมด Continuous)
            if (barcode == lastScannedBarcode && (millis() - lastScannedTime) < 2500) {
                return;
            }
            lastScannedBarcode = barcode;
            lastScannedTime = millis();

            Serial.printf("[GM805-S SCANNED] รหัส: %s\n", barcode.c_str());
            sendBarcodeScan(barcode.c_str());
        }
    }

    // 2. รับค่าจาก Serial Monitor (กด 't' เพื่อเทสเสียง หรือพิมพ์รหัส 10 หลักเพื่อทดสอบส่ง)
    if (Serial.available()) {
        String input = Serial.readStringUntil('\n');
        input.trim();
        if (input.equalsIgnoreCase("t") || input.equalsIgnoreCase("test")) {
            Serial.println("[TEST MANUAL] ทดสอบเสียง Success Tone (ไฟเขียว)...");
            triggerSuccess();
            delay(800);
            Serial.println("[TEST MANUAL] ทดสอบเสียง Error Tone (ไฟแดง)...");
            triggerError();
        } else if (input.length() >= 8) {
            Serial.printf("[DEBUG SERIAL SCANNED] รหัส: %s\n", input.c_str());
            sendBarcodeScan(input.c_str());
        }
    }
}
