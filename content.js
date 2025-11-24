// WarmChat Pro Extension - Precision Timer Version dengan License System
(function() {
    'use strict';

    if (window.warmChatInitialized) {
        console.log('[WarmChat] Already initialized, skipping...');
        return;
    }
    window.warmChatInitialized = true;

    class WarmChat {
        constructor() {
            this.isRunning = false;
            this.settings = {
                minDelay: 30,
                maxDelay: 60,
                dailyMessagePerTarget: 50,
                workStart: '09:00',
                workEnd: '21:00',
                target: '',
                mode: 'starter',
                language: 'indonesia'
            };
            
            this.licenseData = {
                deviceId: '',
                licenseKey: '',
                isValid: false,
                isActive: false,
                lastValidation: null,
                daysRemaining: 0,
                subscription: null
            };
            
            this.conversationFlows = [];
            this.messageCheckInterval = null;
            this.isWAPIInjected = false;
            this.messageHistory = [];
            
            // Per-target counters
            this.targetCounters = new Map();
            this.processedMessages = new Set();
            
            // Daily schedule
            this.dailySchedule = [];
            this.scheduleTimers = new Map();
            
            // Today's messages tracking
            this.todayMessages = [];
            this.lastScheduleDate = null;

            // Auto-reply tracking
            this.pendingReplies = new Map();

            this.init();
        }

        async init() {
            try {
                await this.loadKeywords();
                await this.loadSettings();
                await this.loadLicenseData();
                await this.loadRunningState();
                this.checkDateChange();
                this.injectPanel();
                this.setupEventListeners();
                
                if (this.isRunning) {
                    setTimeout(() => {
                        this.startWarmer();
                    }, 2000);
                }
            } catch (error) {
                console.error('[WarmChat] Init error:', error);
            }
        }

        async loadLicenseData() {
            return new Promise((resolve) => {
                console.log('🔐 Loading license data...');
                chrome.runtime.sendMessage({ action: "getLicenseInfo" }, (response) => {
                    if (response && response.success && response.licenseData) {
                        this.licenseData = response.licenseData;
                        console.log('🔐 License data loaded:', this.licenseData);
                    } else {
                        console.error('🔐 Failed to load license data:', response);
                    }
                    resolve();
                });
            });
        }

        async validateLicense(licenseKey) {
            return new Promise((resolve, reject) => {
                console.log('🔐 Starting license validation...');
                
                if (!licenseKey || licenseKey.trim() === '') {
                    this.addMessageToHistory('system', 'License', 'Please enter license key', 'error');
                    resolve(false);
                    return;
                }

                // Show loading state
                const validateBtn = document.getElementById('validate-license');
                if (validateBtn) {
                    validateBtn.disabled = true;
                    validateBtn.innerHTML = '<span class="warmchat-button-icon">⏳</span>Validating...';
                }

                chrome.runtime.sendMessage({ 
                    action: "validateLicense", 
                    licenseKey: licenseKey 
                }, (response) => {
                    console.log('🔐 License validation response:', response);
                    
                    // Reset button state
                    if (validateBtn) {
                        validateBtn.disabled = false;
                        validateBtn.innerHTML = '<span class="warmchat-button-icon">🔐</span>Validate';
                    }
                    
                    if (chrome.runtime.lastError) {
                        console.error('🔐 Runtime error:', chrome.runtime.lastError);
                        this.addMessageToHistory('system', 'License', `Error: ${chrome.runtime.lastError.message}`, 'error');
                        resolve(false);
                        return;
                    }
                    
                    if (response && response.success) {
                        this.licenseData = response.licenseData;
                        this.addMessageToHistory('system', 'License', 'License validated successfully', 'success');
                        resolve(true);
                    } else {
                        const errorMessage = response?.message || 'License validation failed';
                        this.addMessageToHistory('system', 'License', errorMessage, 'error');
                        resolve(false);
                    }
                });
            });
        }

        async clearLicense() {
            return new Promise((resolve, reject) => {
                console.log('🔐 Clearing license...');
                
                chrome.runtime.sendMessage({ action: "clearLicense" }, (response) => {
                    if (chrome.runtime.lastError) {
                        console.error('🔐 Runtime error:', chrome.runtime.lastError);
                        this.addMessageToHistory('system', 'License', `Error: ${chrome.runtime.lastError.message}`, 'error');
                        resolve(false);
                        return;
                    }
                    
                    if (response && response.success) {
                        this.licenseData = response.licenseData;
                        this.addMessageToHistory('system', 'License', 'License cleared successfully', 'success');
                        resolve(true);
                    } else {
                        this.addMessageToHistory('system', 'License', 'Failed to clear license', 'error');
                        resolve(false);
                    }
                });
            });
        }

        checkDateChange() {
            const today = new Date().toDateString();
            if (this.lastScheduleDate !== today) {
                console.log('📅 New day detected, resetting schedule...');
                this.todayMessages = [];
                this.lastScheduleDate = today;
                this.targetCounters.clear();
                this.clearAllTimers();
                if (this.settings.mode === 'starter') {
                    this.calculateDailySchedule();
                }
                this.saveRunningState();
            }
        }

        async loadKeywords() {
            try {
                const response = await fetch(chrome.runtime.getURL('keywords.json'));
                const data = await response.json();
                this.conversationFlows = data.conversationFlows;
                console.log(`✅ Loaded ${this.conversationFlows.length} conversation flows`);
            } catch (error) {
                console.error('❌ Error loading keywords.json, using default flows');
                this.conversationFlows = this.getDefaultFlows();
            }
        }

        getDefaultFlows() {
            return [
                {
                    "id": "flow_business_id",
                    "name": "Business Flow - Indonesia",
                    "language": "indonesia",
                    "openingMessages": [
                        "{Mohon izin|Dengan hormat} {saya ingin menanyakan tentang layanan|saya tertarik mengetahui lebih detail|boleh tahu lebih lanjut tentang produk}",
                        "{Saya dapat referensi|Ada rekomendasi} tentang {bisnis Anda|layanan yang ditawarkan|perusahaan ini}",
                        "{Berdasarkan informasi|Melalui penelusuran} {saya menemukan profil bisnis Anda|saya tertarik untuk berkolaborasi}"
                    ],
                    "rules": [
                        {
                            "keywords": ["spesifikasi", "fitur", "cara kerja", "kapasitas", "fungsi"],
                            "responses": [
                                "{Kami akan uraikan penjelasan|Siap memberikan gambaran} {mengenai aspek yang ditanyakan|tentang hal tersebut} {secara menyeluruh|dengan uraian lengkap}",
                                "{Untuk hal ini|Mengenai permintaan Anda} {ahli kami siap memberikan penjelasan|kami berikan informasi yang diperlukan} {sesuai keperluan operasional|guna pemahaman yang utuh}"
                            ]
                        },
                        {
                            "keywords": ["harga", "biaya", "investasi", "anggaran", "pembiayaan"],
                            "responses": [
                                "{Untuk komponen ini|Mengenai aspek tersebut} {kami siapkan rincian terperinci|kami ajukan struktur yang jelas} {sesuai kesepakatan bersama|berdasarkan ruang lingkup}",
                                "{Tim terkait|Unit yang menangani} {akan melakukan koordinasi|siap berdiskusi lebih jauh} {untuk pembahasan lebih lanjut|guna analisis menyeluruh}"
                            ]
                        },
                        {
                            "keywords": ["waktu", "jadwal", "timeline", "deadline", "durasi"],
                            "responses": [
                                "{Mengenai aspek ini|Untuk hal tersebut} {kami atur perencanaan eksekusi|kami siapkan kalender kegiatan} {dengan tahapan yang terstruktur|meliputi proses bertahap}",
                                "{Koordinasi pelaksanaan|Penyelarasan agenda} {dilakukan melalui pertemuan tersendiri|kami fasilitasi pembicaraan khusus} {untuk kepastian pelaksanaan|guna akurasi pelaksanaan}"
                            ]
                        },
                        {
                            "keywords": ["demo", "trial", "percobaan", "uji coba", "pilot"],
                            "responses": [
                                "{Untuk tahap ini|Pada fase tersebut} {kami siapkan lingkungan khusus|kami atur setting terpisah} {dengan konfigurasi representatif|menggunakan data contoh}",
                                "{Pada masa evaluasi|Selama periode penilaian} {kami atur presentasi langsung|kami siapkan pemaparan visual} {dengan skenario nyata|sesuai kondisi aktual}"
                            ]
                        },
                        {
                            "keywords": ["kolaborasi", "kerja sama", "partnership", "kemitraan", "sinergi"],
                            "responses": [
                                "{Kami sangat mendukung|Kami menyambut positif} {untuk membahas peluang bersama|mendiskusikan kemungkinan bersama} {yang memberikan keuntungan kedua belah pihak|dengan proposisi nilai yang jelas}",
                                "{Mengenai topik ini|Untuk hal tersebut} {kami memiliki divisi tersendiri|kami siap mengatur pertemuan} {guna eksplorasi lebih mendalam|untuk keselarasan yang optimal}"
                            ]
                        },
                        {
                            "keywords": ["proposal", "penawaran", "quotation", "estimasi", "rincian"],
                            "responses": [
                                "{Untuk dokumen ini|Mengenai bahan tersebut} {kami akan persiapkan dalam waktu singkat|kami atur jadwal pengerjaan} {dengan penjabaran komprehensif|meliputi semua aspek teknis}",
                                "{Kami proses permohonan Anda|Bahan sedang dikerjakan} {dengan mempertimbangkan permintaan|berdasarkan cakupan yang ditetapkan} {untuk hasil terbaik|dengan ketepatan maksimal}"
                            ]
                        },
                        {
                            "keywords": ["rekomendasi", "referensi", "perusahaan", "bisnis", "profil"],
                            "responses": [
                                "{Terima kasih atas kepercayaan|Kami hargai rujukan} {kami memiliki portofolio lengkap|kami siap berbagi pengalaman} {dengan berbagai klien sebelumnya|meliputi berbagai industri}",
                                "{Apresiasi untuk minat|Senang menerima rujukan} {kami akan bagikan profil perusahaan|kami siapkan data lengkap} {tentang perkembangan organisasi|mengenai pencapaian yang telah diraih}"
                            ]
                        }
                    ]
                },
                {
                    "id": "flow_business_en",
                    "name": "Business Flow - English",
                    "language": "english",
                    "openingMessages": [
                        "{With permission|Respectfully} {I'd like to inquire about services|I'm interested in learning more details|may I know more about products}",
                        "{I received referral|There's recommendation} about {your business|services offered|this company}",
                        "{Based on information|Through research} {I found your business profile|I'm interested in collaboration}"
                    ],
                    "rules": [
                        {
                            "keywords": ["specification", "features", "operation", "capacity", "functionality"],
                            "responses": [
                                "{We'll provide detailed explanation|Ready to give overview} {regarding your inquiry|about the matter} {in comprehensive manner|with complete description}",
                                "{For this matter|Regarding your request} {our specialists are available|we'll provide needed information} {according to operational needs|for complete understanding}"
                            ]
                        },
                        {
                            "keywords": ["pricing", "cost", "investment", "budget", "financing"],
                            "responses": [
                                "{For this component|Regarding this aspect} {we'll prepare detailed breakdown|we propose clear structure} {according to mutual agreement|based on scope defined}",
                                "{Related team|Designated unit} {will coordinate directly|ready for further discussion} {for additional conversation|for thorough analysis}"
                            ]
                        },
                        {
                            "keywords": ["timeline", "schedule", "deadline", "duration", "timing"],
                            "responses": [
                                "{Regarding this aspect|For this matter} {we'll arrange execution plan|we prepare activity calendar} {with structured phases|including gradual process}",
                                "{Implementation coordination|Agenda alignment} {conducted through separate meeting|we facilitate special discussion} {for execution certainty|for accuracy in delivery}"
                            ]
                        },
                        {
                            "keywords": ["demonstration", "trial", "testing", "pilot", "evaluation"],
                            "responses": [
                                "{For this stage|During this phase} {we prepare special environment|we arrange separate setting} {with representative configuration|using sample data}",
                                "{During assessment period|Throughout evaluation term} {we arrange live presentation|we prepare visual exposition} {with real scenarios|according to actual conditions}"
                            ]
                        },
                        {
                            "keywords": ["collaboration", "partnership", "alliance", "cooperation", "synergy"],
                            "responses": [
                                "{We fully support|We welcome positively} {to discuss mutual opportunities|exploring possibilities together} {with benefits for both parties|with clear value proposition}",
                                "{Regarding this topic|For this subject} {we have dedicated division|we ready to arrange meeting} {for deeper exploration|for optimal alignment}"
                            ]
                        },
                        {
                            "keywords": ["proposal", "quotation", "estimate", "offer", "detailed"],
                            "responses": [
                                "{For this document|Regarding these materials} {we'll prepare shortly|we schedule completion} {with comprehensive elaboration|covering all technical aspects}",
                                "{We process your request|Materials being worked on} {considering your requirements|based on established scope} {for optimal outcome|with maximum precision}"
                            ]
                        },
                        {
                            "keywords": ["recommendation", "referral", "company", "business", "profile"],
                            "responses": [
                                "{Thank you for confidence|We value introduction} {we maintain complete portfolio|we ready to share experience} {with various previous clients|covering multiple industries}",
                                "{Appreciation for interest|Pleased to receive reference} {we'll share organizational profile|we prepare complete data} {about company development|regarding achievements accomplished}"
                            ]
                        }
                    ]
                }
            ];
        }

        parseSpinText(text) {
            if (!text) return text;
            
            return text.replace(/\{([^}]+)\}/g, (match, options) => {
                const choices = options.split('|');
                const randomIndex = Math.floor(Math.random() * choices.length);
                return choices[randomIndex].trim();
            });
        }

        getRandomMessage(messages) {
            if (!messages || messages.length === 0) return '';
            const randomIndex = Math.floor(Math.random() * messages.length);
            return this.parseSpinText(messages[randomIndex]);
        }

        calculateDailySchedule() {
            this.dailySchedule = [];
            this.clearAllTimers();
            
            console.log('🕒 Calculating daily schedule...');
            console.log('📅 Work Start:', this.settings.workStart);
            console.log('📅 Work End:', this.settings.workEnd);
            console.log('🎯 Target:', this.settings.target);
            console.log('💬 Daily Messages:', this.settings.dailyMessagePerTarget);
            
            const workStart = this.parseTime(this.settings.workStart);
            const workEnd = this.parseTime(this.settings.workEnd);
            
            if (!workStart || !workEnd) {
                console.error('❌ Invalid work hours configuration');
                this.addMessageToHistory('system', 'Error', 'Invalid work hours configuration', 'error');
                return;
            }
            
            // Handle overnight schedule (end time < start time)
            let adjustedWorkEnd = new Date(workEnd);
            const isOvernight = workEnd < workStart;
            
            if (isOvernight) {
                console.log('🌙 Overnight schedule detected, adjusting end time to next day');
                adjustedWorkEnd.setDate(adjustedWorkEnd.getDate() + 1);
            }
            
            const totalWorkMinutes = this.calculateWorkMinutes(workStart, adjustedWorkEnd);
            const totalMessages = this.settings.dailyMessagePerTarget;
            
            console.log('⏰ Work Start:', workStart.toLocaleTimeString());
            console.log('⏰ Work End:', workEnd.toLocaleTimeString() + (isOvernight ? ' (next day)' : ''));
            console.log('📊 Total Work Minutes:', totalWorkMinutes);
            console.log('📊 Total Messages:', totalMessages);
            console.log('🌙 Overnight Schedule:', isOvernight);
            
            if (totalWorkMinutes <= 0 || totalMessages <= 0) {
                console.error('❌ Invalid schedule configuration - work minutes:', totalWorkMinutes, 'total messages:', totalMessages);
                this.addMessageToHistory('system', 'Error', `Invalid schedule: ${totalWorkMinutes} work minutes for ${totalMessages} messages`, 'error');
                return;
            }
            
            if (!this.settings.target) {
                console.error('❌ No target configured');
                this.addMessageToHistory('system', 'Error', 'No target number configured', 'error');
                return;
            }
            
            const intervalMinutes = totalWorkMinutes / totalMessages;
            
            console.log(`📅 Daily Schedule: ${totalMessages} messages over ${(totalWorkMinutes/60).toFixed(1)} hours`);
            console.log(`⏰ Exact interval: ${intervalMinutes.toFixed(2)} minutes between messages`);
            console.log(`🌙 Overnight: ${isOvernight ? 'Yes' : 'No'}`);
            
            let currentTime = new Date(workStart);
            let messageCount = 0;
            
            for (let i = 0; i < totalMessages; i++) {
                // For overnight schedules, we need to handle the date change
                let currentScheduleTime = new Date(currentTime);
                
                // If we've crossed midnight in overnight schedule, adjust the date
                if (isOvernight && currentScheduleTime.getHours() < workStart.getHours()) {
                    currentScheduleTime.setDate(currentScheduleTime.getDate() + 1);
                }
                
                // Check if we've reached the end time (considering overnight)
                let currentEndCheck = new Date(currentScheduleTime);
                if (isOvernight && currentScheduleTime.getHours() < workStart.getHours()) {
                    // If current time is after midnight but before work start, compare with adjusted end
                    if (currentScheduleTime >= adjustedWorkEnd) {
                        console.log(`⏰ Reached end of work hours at message ${i + 1}`);
                        break;
                    }
                } else {
                    // Normal schedule - compare with original end time
                    if (currentScheduleTime >= workEnd && !isOvernight) {
                        console.log(`⏰ Reached end of work hours at message ${i + 1}`);
                        break;
                    }
                }
                
                const scheduleEntry = {
                    id: `msg_${this.settings.target}_${i}_${currentScheduleTime.getTime()}`,
                    target: this.settings.target,
                    scheduledTime: new Date(currentScheduleTime),
                    message: this.generateDynamicMessage(),
                    status: 'scheduled',
                    sent: false,
                    actualSentTime: null,
                    messageContent: '',
                    scheduleIndex: i,
                    isOvernight: isOvernight
                };
                
                this.dailySchedule.push(scheduleEntry);
                messageCount++;
                
                const exactInterval = intervalMinutes * 60 * 1000;
                currentTime = new Date(currentTime.getTime() + exactInterval);
            }
            
            console.log(`✅ Scheduled ${messageCount} messages for ${this.settings.target}`);
            
            this.dailySchedule.sort((a, b) => a.scheduledTime - b.scheduledTime);
            
            console.log(`📋 Generated ${this.dailySchedule.length} scheduled messages total`);
            
            if (this.dailySchedule.length > 0) {
                console.log('📅 First 10 scheduled messages:');
                this.dailySchedule.slice(0, 10).forEach((s, i) => {
                    const dateInfo = s.isOvernight && s.scheduledTime.getDate() !== workStart.getDate() ? ' (next day)' : '';
                    console.log(`  ${i + 1}. ${s.scheduledTime.toLocaleTimeString()}${dateInfo} -> ${s.target}: ${s.message.substring(0, 30)}...`);
                });
                
                // Show overnight info if applicable
                if (isOvernight) {
                    const overnightMessages = this.dailySchedule.filter(s => s.scheduledTime.getDate() !== workStart.getDate());
                    console.log(`🌙 ${overnightMessages.length} messages scheduled for next day`);
                }
            }
            
            this.renderDailySchedule();
            this.saveRunningState();
        }

        parseTime(timeStr) {
            try {
                if (!timeStr) {
                    console.error('❌ Time string is empty');
                    return null;
                }
                
                if (!timeStr.includes(':')) {
                    console.error('❌ Invalid time format, missing colon:', timeStr);
                    return null;
                }
                
                const [hours, minutes] = timeStr.split(':').map(Number);
                
                if (isNaN(hours) || isNaN(minutes) || hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
                    console.error('❌ Invalid time values:', timeStr);
                    return null;
                }
                
                const now = new Date();
                const time = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes);
                
                if (isNaN(time.getTime())) {
                    console.error('❌ Invalid time object created from:', timeStr);
                    return null;
                }
                
                console.log(`✅ Successfully parsed time: ${timeStr} -> ${time.toLocaleTimeString()}`);
                return time;
            } catch (error) {
                console.error('❌ Error parsing time:', timeStr, error);
                return null;
            }
        }

        calculateWorkMinutes(start, end) {
            if (!start || !end) {
                console.error('❌ Invalid start or end time for work minutes calculation');
                return 0;
            }
            
            const diffMs = end - start;
            const diffMinutes = diffMs / (1000 * 60);
            
            console.log(`⏰ Work minutes calculation: ${diffMinutes} minutes (${(diffMinutes/60).toFixed(1)} hours)`);
            return diffMinutes;
        }

        isWithinWorkHours() {
            const now = new Date();
            const currentTime = now.getHours().toString().padStart(2, '0') + ':' + 
                               now.getMinutes().toString().padStart(2, '0');
            
            const workStart = this.settings.workStart;
            const workEnd = this.settings.workEnd;
            
            // Handle overnight schedule
            if (workEnd < workStart) {
                // Overnight: current time should be >= workStart OR <= workEnd
                return currentTime >= workStart || currentTime <= workEnd;
            } else {
                // Normal schedule: current time should be between workStart and workEnd
                return currentTime >= workStart && currentTime <= workEnd;
            }
        }

        generateDynamicMessage() {
            // Pilih flow berdasarkan bahasa setting
            let availableFlows = this.conversationFlows;
            
            if (this.settings.language !== 'both') {
                availableFlows = this.conversationFlows.filter(flow => 
                    flow.language === this.settings.language
                );
            }
            
            if (availableFlows.length === 0) {
                availableFlows = this.conversationFlows;
            }
            
            const flowIndex = Math.floor(Math.random() * availableFlows.length);
            const selectedFlow = availableFlows[flowIndex];
            const openingMessages = selectedFlow.openingMessages;
            
            const randomIndex = Math.floor(Math.random() * openingMessages.length);
            const message = this.parseSpinText(openingMessages[randomIndex]);
            
            console.log(`🎯 Generated message for ${this.settings.language}: ${message}`);
            return message;
        }

        clearAllTimers() {
            console.log('🧹 Clearing all schedule timers...');
            for (const [scheduleId, timer] of this.scheduleTimers) {
                clearTimeout(timer);
                console.log(`🧹 Cleared timer for ${scheduleId}`);
            }
            this.scheduleTimers.clear();
            
            // Clear pending replies
            for (const [replyId, timer] of this.pendingReplies) {
                clearTimeout(timer);
                console.log(`🧹 Cleared pending reply ${replyId}`);
            }
            this.pendingReplies.clear();
        }

        setupPrecisionTimers() {
            console.log('⏰ Setting up precision timers...');
            const now = new Date();
            let timerCount = 0;
            
            for (const schedule of this.dailySchedule) {
                if (schedule.sent || this.scheduleTimers.has(schedule.id)) {
                    continue;
                }
                
                const timeUntilSend = schedule.scheduledTime.getTime() - now.getTime();
                
                if (timeUntilSend <= 0) {
                    console.log(`⏰ Missed schedule: ${schedule.scheduledTime.toLocaleTimeString()}`);
                    schedule.status = 'missed';
                    this.updateScheduleStatus(schedule.id, 'missed');
                } else {
                    const timerId = setTimeout(() => {
                        this.executeScheduledMessage(schedule);
                    }, timeUntilSend);
                    
                    this.scheduleTimers.set(schedule.id, timerId);
                    timerCount++;
                    
                    const hoursUntil = Math.floor(timeUntilSend / (1000 * 60 * 60));
                    const minutesUntil = Math.floor((timeUntilSend % (1000 * 60 * 60)) / (1000 * 60));
                    
                    console.log(`⏰ Timer set for ${schedule.scheduledTime.toLocaleTimeString()} (in ${hoursUntil}h ${minutesUntil}m)`);
                    console.log(`   Message: ${schedule.message.substring(0, 50)}...`);
                }
            }
            
            console.log(`✅ Set up ${timerCount} precision timers`);
            this.renderDailySchedule();
        }

        async executeScheduledMessage(schedule) {
            if (!this.isRunning) {
                console.log('❌ Warmer not running, skipping scheduled message');
                return;
            }
            
            console.log(`🕒 EXECUTING PRECISION TIMER for ${schedule.scheduledTime.toLocaleTimeString()}`);
            console.log(`   Target: ${schedule.target}`);
            console.log(`   Message: ${schedule.message}`);
            
            schedule.status = 'sending';
            this.updateScheduleStatus(schedule.id, 'sending');
            
            if (!this.isWithinWorkHours()) {
                console.log('⏰ Outside work hours, skipping scheduled message');
                schedule.status = 'skipped';
                this.updateScheduleStatus(schedule.id, 'skipped');
                this.scheduleTimers.delete(schedule.id);
                return;
            }
            
            if (!this.canSendToTarget(schedule.target)) {
                console.log(`🎯 ${schedule.target} reached daily limit`);
                schedule.status = 'limit_reached';
                this.updateScheduleStatus(schedule.id, 'limit_reached');
                this.scheduleTimers.delete(schedule.id);
                return;
            }
            
            try {
                console.log(`📤 Sending message to ${schedule.target}...`);
                const success = await this.sendMessage(schedule.target, schedule.message);
                
                if (success) {
                    this.incrementTargetMessageCount(schedule.target);
                    schedule.sent = true;
                    schedule.status = 'sent';
                    schedule.actualSentTime = new Date();
                    schedule.messageContent = schedule.message;
                    
                    this.todayMessages.push({
                        target: schedule.target,
                        message: schedule.message,
                        scheduledTime: schedule.scheduledTime,
                        actualSentTime: schedule.actualSentTime,
                        status: 'sent'
                    });
                    
                    const timeDiff = schedule.actualSentTime.getTime() - schedule.scheduledTime.getTime();
                    console.log(`✅ PRECISION SENT: "${schedule.message}" to ${schedule.target}`);
                    console.log(`   Scheduled: ${schedule.scheduledTime.toLocaleTimeString()}`);
                    console.log(`   Actual: ${schedule.actualSentTime.toLocaleTimeString()}`);
                    console.log(`   Time difference: ${timeDiff/1000} seconds`);
                    
                    this.addMessageToHistory('sent', schedule.target, schedule.message, 'sent');
                } else {
                    schedule.status = 'failed';
                    console.error(`❌ Failed to send scheduled message to ${schedule.target}`);
                }
                
                this.updateScheduleStatus(schedule.id, schedule.status);
                await this.saveRunningState();
                
            } catch (error) {
                console.error('💥 Error sending scheduled message:', error);
                schedule.status = 'failed';
                this.updateScheduleStatus(schedule.id, 'failed');
            }
            
            this.scheduleTimers.delete(schedule.id);
        }

        async loadRunningState() {
            return new Promise((resolve) => {
                chrome.storage.local.get(['warmerRunningState'], (result) => {
                    if (result.warmerRunningState) {
                        this.isRunning = result.warmerRunningState.isRunning || false;
                        this.messageHistory = result.warmerRunningState.messageHistory || [];
                        this.processedMessages = new Set(result.warmerRunningState.processedMessages || []);
                        this.targetCounters = new Map(result.warmerRunningState.targetCounters || []);
                        this.dailySchedule = result.warmerRunningState.dailySchedule || [];
                        this.todayMessages = result.warmerRunningState.todayMessages || [];
                        this.lastScheduleDate = result.warmerRunningState.lastScheduleDate;
                        
                        this.dailySchedule.forEach(schedule => {
                            if (schedule.scheduledTime) {
                                schedule.scheduledTime = new Date(schedule.scheduledTime);
                            }
                            if (schedule.actualSentTime) {
                                schedule.actualSentTime = new Date(schedule.actualSentTime);
                            }
                        });
                    }
                    resolve();
                });
            });
        }

        async saveRunningState() {
            const runningState = {
                isRunning: this.isRunning,
                messageHistory: this.messageHistory.slice(-100),
                processedMessages: Array.from(this.processedMessages),
                targetCounters: Array.from(this.targetCounters.entries()),
                dailySchedule: this.dailySchedule,
                todayMessages: this.todayMessages,
                lastScheduleDate: this.lastScheduleDate
            };
            
            return new Promise((resolve) => {
                chrome.storage.local.set({ warmerRunningState: runningState }, resolve);
            });
        }

        getTargetMessageCount(target) {
            return this.targetCounters.get(target) || 0;
        }

        setTargetMessageCount(target, count) {
            this.targetCounters.set(target, count);
        }

        incrementTargetMessageCount(target) {
            const current = this.getTargetMessageCount(target);
            this.setTargetMessageCount(target, current + 1);
        }

        canSendToTarget(target) {
            const currentCount = this.getTargetMessageCount(target);
            return currentCount < this.settings.dailyMessagePerTarget;
        }

        injectPanel() {
            const existingPanel = document.getElementById('warmchat-panel');
            if (existingPanel) existingPanel.remove();
    const iconUrl = chrome.runtime.getURL('icons/icon128.png');
    console.log('🔍 Icon URL:', iconUrl); // DEBUG
    
    // Test apakah icon bisa di-load
    const testImg = new Image();
    testImg.onload = () => console.log('✅ Icon loaded successfully');
    testImg.onerror = () => console.log('❌ Icon failed to load');
    testImg.src = iconUrl;
    

            const panelHTML = `
                <div id="warmchat-panel" class="warmchat-panel">
                    <div class="warmchat-header">
                        <div class="warmchat-title">
                            <img src="${iconUrl}" class="warmchat-icon-img" alt="WarmChat">
                            WarmChat Pro
                            <span class="warmchat-version">v3.2</span>
                        </div>
                        <div class="warmchat-header-controls">
                            <button class="warmchat-minimize" title="Minimize">−</button>
                            <button class="warmchat-close" title="Close">×</button>
                        </div>
                    </div>
                    
                    <div class="warmchat-body">
                        <!-- License Section -->
                        <div class="warmchat-section">
                            <div class="warmchat-license-section">
                                <label class="warmchat-label">License Key</label>
                                <div class="warmchat-license-input-group">
                                    <input 
                                        type="password" 
                                        id="license-key"
                                        class="warmchat-input"
                                        placeholder="Enter your license key"
                                        value="${this.licenseData.licenseKey || ''}"
                                        ${this.licenseData.isValid ? 'disabled' : ''}
                                    >
                                    <button id="validate-license" class="warmchat-button warmchat-primary" ${this.licenseData.isValid ? 'style="display: none;"' : ''}>
                                        <span class="warmchat-button-icon">🔐</span>
                                        Validate
                                    </button>
                                    <button id="clear-license" class="warmchat-button warmchat-secondary" ${!this.licenseData.isValid ? 'style="display: none;"' : ''}>
                                        <span class="warmchat-button-icon">🔄</span>
                                        Clear
                                    </button>
                                </div>
                                <div id="license-status" class="warmchat-license-status ${this.licenseData.isValid ? 'valid' : 'invalid'}">
                                    ${this.renderLicenseStatus()}
                                </div>
                            </div>
                        </div>

                        ${this.licenseData.isValid ? `
                        <!-- Main Settings (Only show if license is valid) -->
                        <div class="warmchat-section">
                            <div class="warmchat-toggle-group">
                                <label class="warmchat-toggle ${this.isRunning ? 'warmchat-toggle-disabled' : ''}">
                                    <input type="checkbox" id="mode-toggle" ${this.settings.mode === 'receiver' ? 'checked' : ''} ${this.isRunning ? 'disabled' : ''}>
                                    <span class="warmchat-toggle-slider"></span>
                                    <span class="warmchat-toggle-labels">
                                        <span class="warmchat-toggle-starter ${this.settings.mode === 'starter' ? 'active' : ''}">Starter</span>
                                        <span class="warmchat-toggle-receiver ${this.settings.mode === 'receiver' ? 'active' : ''}">Receiver</span>
                                    </span>
                                </label>
                                <div class="warmchat-mode-desc" id="mode-description">
                                    ${this.settings.mode === 'starter' ? 
                                        'Start conversations with target' : 
                                        'Auto-reply to incoming messages'}
                                    ${this.isRunning ? '<div class="warmchat-mode-locked">🔒 Mode locked while running</div>' : ''}
                                </div>
                            </div>
                        </div>

                        <div id="starter-settings" class="warmchat-settings-group ${this.settings.mode === 'starter' ? 'active' : ''}">
                            <div class="warmchat-section">
                                <label class="warmchat-label">Message Language</label>
                                <select id="language-select" class="warmchat-select" ${this.isRunning ? 'disabled' : ''}>
                                    <option value="indonesia" ${this.settings.language === 'indonesia' ? 'selected' : ''}>Indonesia</option>
                                    <option value="english" ${this.settings.language === 'english' ? 'selected' : ''}>English</option>
                                    <option value="both" ${this.settings.language === 'both' ? 'selected' : ''}>Both</option>
                                </select>
                            </div>

                            <div class="warmchat-section">
                                <label class="warmchat-label">Target Number</label>
                                <input 
                                    type="text" 
                                    id="target-number"
                                    class="warmchat-input"
                                    placeholder="Example: 6281234567890"
                                    value="${this.settings.target}"
                                    ${this.isRunning ? 'disabled' : ''}
                                >
                                <div class="warmchat-hint">Enter WhatsApp number with country code</div>
                            </div>
                            
                            <div class="warmchat-section">
                                <label class="warmchat-label">Daily Messages</label>
                                <input type="number" id="daily-message-per-target" class="warmchat-input" value="${this.settings.dailyMessagePerTarget}" min="1" max="1000" ${this.isRunning ? 'disabled' : ''}>
                            </div>
                            
                            <div class="warmchat-section">
                                <label class="warmchat-label">Work Schedule</label>
                                <div class="warmchat-row">
                                    <div class="warmchat-input-group">
                                        <label>Start Time</label>
                                        <input type="time" id="work-start" class="warmchat-input" value="${this.settings.workStart}" ${this.isRunning ? 'disabled' : ''}>
                                    </div>
                                    <div class="warmchat-input-group">
                                        <label>End Time</label>
                                        <input type="time" id="work-end" class="warmchat-input" value="${this.settings.workEnd}" ${this.isRunning ? 'disabled' : ''}>
                                    </div>
                                </div>
                                <div class="warmchat-hint" id="schedule-hint">
                                    ${this.settings.workEnd < this.settings.workStart ? '🌙 Overnight schedule detected' : 'Normal schedule'}
                                </div>
                            </div>

                            <div class="warmchat-section">
                                <label class="warmchat-label">Schedule Statistics</label>
                                <div id="schedule-stats" class="warmchat-stats-grid">
                                    ${this.renderScheduleStats()}
                                </div>
                            </div>
                        </div>

                        <div id="receiver-settings" class="warmchat-settings-group ${this.settings.mode === 'receiver' ? 'active' : ''}">
                            <div class="warmchat-section">
                                <div class="warmchat-info-box">
                                    <div class="warmchat-info-icon">💬</div>
                                    <div class="warmchat-info-content">
                                        <div class="warmchat-info-title">Auto-Reply Mode Active</div>
                                        <div class="warmchat-info-desc">
                                            System will automatically reply to incoming messages with 30-60 seconds delay.
                                            Replies also count towards daily limit.
                                        </div>
                                    </div>
                                </div>
                            </div>
                            
                            <div class="warmchat-section">
                                <label class="warmchat-label">Reply Delay (seconds)</label>
                                <div class="warmchat-row">
                                    <div class="warmchat-input-group">
                                        <label>Min</label>
                                        <input type="number" id="reply-min-delay" class="warmchat-input" value="30" min="10" max="120" ${this.isRunning ? 'disabled' : ''}>
                                    </div>
                                    <div class="warmchat-input-group">
                                        <label>Max</label>
                                        <input type="number" id="reply-max-delay" class="warmchat-input" value="60" min="20" max="180" ${this.isRunning ? 'disabled' : ''}>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="warmchat-section">
                            <div class="warmchat-controls">
                                <button id="start-warmer" class="warmchat-button warmchat-primary" ${this.isRunning ? 'style="display: none;"' : ''}>
                                    <span class="warmchat-button-icon">🚀</span>
                                    Start WarmChat
                                </button>
                                <button id="stop-warmer" class="warmchat-button warmchat-secondary" ${!this.isRunning ? 'style="display: none;"' : ''}>
                                    <span class="warmchat-button-icon">⏹️</span>
                                    Stop WarmChat
                                </button>
                                <button id="loading-warmer" class="warmchat-button warmchat-loading" style="display: none;">
                                    <span class="warmchat-button-icon">⏳</span>
                                    Loading...
                                </button>
                            </div>
                        </div>

                        <div class="warmchat-section">
                            <div id="warmer-status" class="warmchat-status ${this.isRunning ? 'running' : 'stopped'}">
                                <div class="warmchat-status-icon">${this.isRunning ? '🟢' : '🔴'}</div>
                                <div class="warmchat-status-content">
                                    <div class="warmchat-status-title">Status: ${this.isRunning ? 'Running' : 'Stopped'}</div>
                                    <div class="warmchat-status-desc">${this.isRunning ? 
                                        (this.settings.mode === 'starter' ? 'Precision timers active' : 'Auto-reply active') : 
                                        'Click Start to begin warming'}</div>
                                </div>
                            </div>
                        </div>

                        <div class="warmchat-section">
                            <div class="warmchat-section-header">
                                <label class="warmchat-label">Today's Message Schedule</label>
                                <div class="warmchat-header-actions">
                                    <button class="warmchat-refresh" id="refresh-schedule" title="Refresh Schedule">↻</button>
                                    <button class="warmchat-clear-history" id="clear-history">Clear</button>
                                </div>
                            </div>
                            <div class="warmchat-table-container">
                                <table class="warmchat-table">
                                    <thead>
                                        <tr>
                                            <th>Time</th>
                                            <th>Contact</th>
                                            <th>Message</th>
                                            <th>Status</th>
                                        </tr>
                                    </thead>
                                    <tbody id="message-history-body">
                                        ${this.renderMessageHistory()}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        ` : `
                        <!-- Demo Section for unlicensed users -->
                        <div class="warmchat-section">
                            <div class="warmchat-info-box">
                                <div class="warmchat-info-icon">🔒</div>
                                <div class="warmchat-info-content">
                                    <div class="warmchat-info-title">License Required</div>
                                    <div class="warmchat-info-desc">
                                        Please enter a valid license key to unlock all features of WarmChat Pro.
                                        If you don't have a license, please contact support.
                                    </div>
                                </div>
                            </div>
                        </div>
                        `}
                    </div>
                </div>
            `;

            document.body.insertAdjacentHTML('beforeend', panelHTML);
            this.updateUIFromSettings();
            this.setupPanelControls();
            this.addIconStyles();
        }
addIconStyles() {
    const styles = `
        .warmchat-icon-img {
            width: 36px !important;
            height: 36px !important;
            object-fit: contain !important;
            display: block !important;
            border-radius: 10px !important;
            
            /* Background putih bersih */
            background: #ffffff !important;
            
            padding: 6px !important;
            box-shadow: 
                0 4px 12px rgba(0,0,0,0.15),
                0 0 0 1px rgba(0,0,0,0.1) !important;
            border: 2px solid rgba(255,255,255,0.8) !important;
        }
        
        .warmchat-title {
            display: flex !important;
            align-items: center !important;
            gap: 12px !important;
            font-weight: 700 !important;
            font-size: 22px !important;
            color: #2d3748 !important;
        }
    `;
    
    const styleSheet = document.createElement('style');
    styleSheet.textContent = styles;
    document.head.appendChild(styleSheet);
}

        renderLicenseStatus() {
            if (this.licenseData.isValid) {
                return `
                    <div class="warmchat-license-valid">
                        <div class="warmchat-license-icon">✅</div>
                        <div class="warmchat-license-info">
                            <div class="warmchat-license-title">License Valid</div>
                            <div class="warmchat-license-details">
                                ${this.licenseData.daysRemaining > 0 ? 
                                    `${this.licenseData.daysRemaining} days remaining` : 
                                    'Active subscription'}
                                ${this.licenseData.subscription ? ` • ${this.licenseData.subscription.name}` : ''}
                                ${this.licenseData.deviceInfo ? ` • Device: ${this.licenseData.deviceInfo.deviceId.substring(0, 8)}...` : ''}
                            </div>
                        </div>
                    </div>
                `;
            } else {
                return `
                    <div class="warmchat-license-invalid">
                        <div class="warmchat-license-icon">❌</div>
                        <div class="warmchat-license-info">
                            <div class="warmchat-license-title">No Valid License</div>
                            <div class="warmchat-license-details">Enter your license key to activate WarmChat Pro</div>
                        </div>
                    </div>
                `;
            }
        }

        renderScheduleStats() {
            if (!this.settings.target) {
                return '<div class="warmchat-empty">No target configured</div>';
            }

            const totalMessages = this.settings.dailyMessagePerTarget;
            const now = new Date();
            
            let sentMessages = 0;
            let pendingMessages = 0;
            let activeTimers = 0;
            let nextMessageTime = 'N/A';
            let nextMessageIn = 'N/A';
            
            if (this.dailySchedule.length > 0) {
                sentMessages = this.dailySchedule.filter(msg => msg.sent).length;
                pendingMessages = this.dailySchedule.filter(msg => !msg.sent).length;
                activeTimers = this.scheduleTimers.size;
                
                const nextMessage = this.dailySchedule.find(msg => !msg.sent && msg.scheduledTime > now);
                if (nextMessage) {
                    nextMessageTime = nextMessage.scheduledTime.toLocaleTimeString();
                    const timeDiff = Math.round((nextMessage.scheduledTime - now) / 1000 / 60);
                    nextMessageIn = `${timeDiff} minutes`;
                }
            }

            return `
                <div class="warmchat-stats-container">
                    <div class="warmchat-stat-item">
                        <div class="warmchat-stat-value">${totalMessages}</div>
                        <div class="warmchat-stat-label">Total Messages</div>
                    </div>
                    <div class="warmchat-stat-item">
                        <div class="warmchat-stat-value">${sentMessages}</div>
                        <div class="warmchat-stat-label">Sent</div>
                    </div>
                    <div class="warmchat-stat-item">
                        <div class="warmchat-stat-value">${pendingMessages}</div>
                        <div class="warmchat-stat-label">Pending</div>
                    </div>
                    <div class="warmchat-stat-item">
                        <div class="warmchat-stat-value">${activeTimers}</div>
                        <div class="warmchat-stat-label">Active Timers</div>
                    </div>
                    <div class="warmchat-stat-item">
                        <div class="warmchat-stat-value">${nextMessageTime}</div>
                        <div class="warmchat-stat-label">Next Message</div>
                    </div>
                    <div class="warmchat-stat-item">
                        <div class="warmchat-stat-value">${nextMessageIn}</div>
                        <div class="warmchat-stat-label">Time Until Next</div>
                    </div>
                </div>
            `;
        }

        renderMessageHistory() {
            if (this.dailySchedule.length === 0) {
                return '<tr><td colspan="4" class="warmchat-empty">No scheduled messages yet</td></tr>';
            }
            
            const now = new Date();
            
            return this.dailySchedule.map((schedule) => {
                const isPast = schedule.scheduledTime < now;
                const timeClass = isPast ? 'warmchat-time-past' : 'warmchat-time-future';
                const isOverdue = isPast && !schedule.sent && schedule.status !== 'missed';
                const overdueClass = isOverdue ? 'warmchat-time-overdue' : '';
                const hasTimer = this.scheduleTimers.has(schedule.id) ? 'warmchat-has-timer' : '';
                const isNextDay = schedule.isOvernight && schedule.scheduledTime.getDate() !== now.getDate();
                const dateInfo = isNextDay ? ' (next day)' : '';
                
                return `
                    <tr class="warmchat-history-row status-${schedule.status} ${hasTimer}">
                        <td class="warmchat-time ${timeClass} ${overdueClass}">
                            <div class="warmchat-time-display">${schedule.scheduledTime.toLocaleTimeString()}${dateInfo}</div>
                            ${schedule.actualSentTime ? 
                                `<div class="warmchat-actual-time">Sent: ${schedule.actualSentTime.toLocaleTimeString()}</div>` : 
                                this.scheduleTimers.has(schedule.id) ? '<div class="warmchat-timer-active">⏰ Timer Set</div>' : ''
                            }
                            ${isOverdue ? '<div class="warmchat-overdue-badge">OVERDUE</div>' : ''}
                        </td>
                        <td class="warmchat-contact" title="${schedule.target}">${this.formatNumber(schedule.target)}</td>
                        <td class="warmchat-message" title="${schedule.message}">
                            <div class="warmchat-message-preview">${this.truncateText(schedule.message, 40)}</div>
                        </td>
                        <td class="warmchat-status-cell">
                            <span class="warmchat-status-badge status-${schedule.status}">${schedule.status}</span>
                        </td>
                    </tr>
                `;
            }).join('');
        }

        renderDailySchedule() {
            const scheduleContainer = document.getElementById('message-history-body');
            if (scheduleContainer) {
                scheduleContainer.innerHTML = this.renderMessageHistory();
            }
            
            const statsContainer = document.getElementById('schedule-stats');
            if (statsContainer) {
                statsContainer.innerHTML = this.renderScheduleStats();
            }
            
            // Update schedule hint
            const scheduleHint = document.getElementById('schedule-hint');
            if (scheduleHint) {
                scheduleHint.textContent = this.settings.workEnd < this.settings.workStart ? 
                    '🌙 Overnight schedule detected' : 'Normal schedule';
            }
        }

        setupPanelControls() {
            // License controls
            const validateLicenseBtn = document.getElementById('validate-license');
            const clearLicenseBtn = document.getElementById('clear-license');
            const licenseKeyInput = document.getElementById('license-key');

            if (validateLicenseBtn) {
                validateLicenseBtn.addEventListener('click', async () => {
                    const licenseKey = licenseKeyInput.value.trim();
                    console.log('🔐 Validate button clicked, license key:', licenseKey);
                    
                    const isValid = await this.validateLicense(licenseKey);
                    console.log('🔐 License validation result:', isValid);
                    
                    if (isValid) {
                        // Reload the panel with licensed features
                        this.injectPanel();
                    }
                });
            }

            if (clearLicenseBtn) {
                clearLicenseBtn.addEventListener('click', async () => {
                    console.log('🔐 Clear license button clicked');
                    const success = await this.clearLicense();
                    if (success) {
                        this.injectPanel();
                    }
                });
            }

            // Only setup other controls if license is valid
            if (!this.licenseData.isValid) {
                return;
            }

            const modeToggle = document.getElementById('mode-toggle');
            if (modeToggle) {
                modeToggle.addEventListener('change', (e) => {
                    if (this.isRunning) {
                        e.preventDefault();
                        return;
                    }
                    this.settings.mode = e.target.checked ? 'receiver' : 'starter';
                    this.toggleModeSettings();
                    this.saveSettings();
                });
            }

            const languageSelect = document.getElementById('language-select');
            if (languageSelect) {
                languageSelect.addEventListener('change', (e) => {
                    if (this.isRunning) return;
                    this.settings.language = e.target.value;
                    this.saveSettings();
                });
            }

            const minimizeBtn = document.querySelector('.warmchat-minimize');
            if (minimizeBtn) {
                minimizeBtn.addEventListener('click', () => {
                    this.toggleMinimize();
                });
            }

            const clearHistoryBtn = document.getElementById('clear-history');
            if (clearHistoryBtn) {
                clearHistoryBtn.addEventListener('click', () => {
                    this.clearHistory();
                });
            }

            const refreshBtn = document.getElementById('refresh-schedule');
            if (refreshBtn) {
                refreshBtn.addEventListener('click', () => {
                    this.refreshSchedule();
                });
            }

            // Setup target input
            const targetInput = document.getElementById('target-number');
            if (targetInput) {
                targetInput.addEventListener('input', this.debounce(() => {
                    if (this.isRunning) return;
                    this.updateTargetFromInput();
                    this.saveSettings();
                    if (this.settings.mode === 'starter') {
                        this.calculateDailySchedule();
                    }
                }, 500));
            }

            // Setup time inputs
            const workStartInput = document.getElementById('work-start');
            const workEndInput = document.getElementById('work-end');
            if (workStartInput && workEndInput) {
                const updateScheduleHint = () => {
                    const scheduleHint = document.getElementById('schedule-hint');
                    if (scheduleHint) {
                        scheduleHint.textContent = workEndInput.value < workStartInput.value ? 
                            '🌙 Overnight schedule detected' : 'Normal schedule';
                    }
                };

                workStartInput.addEventListener('change', () => {
                    if (this.isRunning) return;
                    this.saveSettings();
                    updateScheduleHint();
                    if (this.settings.mode === 'starter') {
                        this.calculateDailySchedule();
                    }
                });

                workEndInput.addEventListener('change', () => {
                    if (this.isRunning) return;
                    this.saveSettings();
                    updateScheduleHint();
                    if (this.settings.mode === 'starter') {
                        this.calculateDailySchedule();
                    }
                });
            }

            // Setup start/stop buttons
            const startBtn = document.getElementById('start-warmer');
            const stopBtn = document.getElementById('stop-warmer');
            
            if (startBtn) {
                startBtn.addEventListener('click', () => {
                    this.startWarmer();
                });
            }
            
            if (stopBtn) {
                stopBtn.addEventListener('click', () => {
                    this.stopWarmer();
                });
            }

            this.toggleModeSettings();
        }

        updateTargetFromInput() {
            const targetInput = document.getElementById('target-number');
            
            if (targetInput) {
                this.settings.target = targetInput.value.trim();
            }
        }

        updateScheduleStatus(scheduleId, status) {
            const schedule = this.dailySchedule.find(s => s.id === scheduleId);
            if (schedule) {
                schedule.status = status;
                this.renderDailySchedule();
            }
        }

        toggleModeSettings() {
            const starterSettings = document.getElementById('starter-settings');
            const receiverSettings = document.getElementById('receiver-settings');
            const modeDescription = document.getElementById('mode-description');

            if (this.settings.mode === 'starter') {
                if (starterSettings) starterSettings.classList.add('active');
                if (receiverSettings) receiverSettings.classList.remove('active');
                if (modeDescription) modeDescription.textContent = 'Start conversations with target';
            } else {
                if (starterSettings) starterSettings.classList.remove('active');
                if (receiverSettings) receiverSettings.classList.add('active');
                if (modeDescription) modeDescription.textContent = 'Auto-reply to incoming messages';
            }
        }

        setupEventListeners() {
            document.addEventListener('click', (e) => {
                if (e.target.classList.contains('warmchat-close')) {
                    this.closePanel();
                }
            });

            document.addEventListener('input', this.debounce(() => {
                if (this.isRunning) return;
                this.saveSettings();
                if (this.settings.mode === 'starter') {
                    this.calculateDailySchedule();
                }
            }, 500));
        }

        debounce(func, wait) {
            let timeout;
            return function executedFunction(...args) {
                const later = () => {
                    clearTimeout(timeout);
                    func(...args);
                };
                clearTimeout(timeout);
                timeout = setTimeout(later, wait);
            };
        }

        async loadSettings() {
            return new Promise((resolve) => {
                chrome.storage.local.get(['warmerSettings'], (result) => {
                    if (result.warmerSettings) {
                        this.settings = { ...this.settings, ...result.warmerSettings };
                    }
                    resolve();
                });
            });
        }

        async saveSettings() {
            this.loadSettingsFromUI();
            return new Promise((resolve) => {
                chrome.storage.local.set({ warmerSettings: this.settings }, resolve);
            });
        }

        loadSettingsFromUI() {
            const dailyMessagePerTarget = document.getElementById('daily-message-per-target')?.value;
            const workStart = document.getElementById('work-start')?.value;
            const workEnd = document.getElementById('work-end')?.value;
            
            this.settings.dailyMessagePerTarget = dailyMessagePerTarget ? parseInt(dailyMessagePerTarget) : 50;
            this.settings.workStart = workStart || '09:00';
            this.settings.workEnd = workEnd || '21:00';
            
            this.updateTargetFromInput();
        }

        updateUIFromSettings() {
            const dailyMessagePerTarget = document.getElementById('daily-message-per-target');
            const workStart = document.getElementById('work-start');
            const workEnd = document.getElementById('work-end');
            const targetNumber = document.getElementById('target-number');
            const languageSelect = document.getElementById('language-select');
            const scheduleHint = document.getElementById('schedule-hint');
            
            if (dailyMessagePerTarget) dailyMessagePerTarget.value = this.settings.dailyMessagePerTarget;
            if (workStart) workStart.value = this.settings.workStart;
            if (workEnd) workEnd.value = this.settings.workEnd;
            if (targetNumber) targetNumber.value = this.settings.target;
            if (languageSelect) languageSelect.value = this.settings.language;
            if (scheduleHint) {
                scheduleHint.textContent = this.settings.workEnd < this.settings.workStart ? 
                    '🌙 Overnight schedule detected' : 'Normal schedule';
            }
            
            if (this.settings.mode === 'starter') {
                this.calculateDailySchedule();
            }
        }

        async startWarmer() {
            if (this.isRunning) return;
            
            // Check license validity before starting
            if (!this.licenseData.isValid) {
                this.addMessageToHistory('system', 'License', 'Please validate your license first', 'error');
                return;
            }
            
            this.showLoadingState();
            this.loadSettingsFromUI();
            this.checkDateChange();
            
            if (this.settings.mode === 'starter' && !this.validateStarterSettings()) {
                this.hideLoadingState();
                return;
            }
            
            if (!this.isWAPIInjected) {
                const injected = await this.injectWAPIScript();
                if (!injected) {
                    this.addMessageToHistory('system', 'Error', 'Failed to inject WWebJS', 'error');
                    this.hideLoadingState();
                    return;
                }
            }
            
            this.isRunning = true;
            
            // Always start message listener for both modes
            this.startMessageListener();
            
            if (this.settings.mode === 'starter') {
                this.calculateDailySchedule();
                this.setupPrecisionTimers();
            }
            
            await this.saveRunningState();
            this.updateUI('running');
            
            this.addMessageToHistory('system', 'System', `WarmChat started - ${this.settings.mode} mode`, 'success');
        }

        stopWarmer() {
            this.isRunning = false;
            this.clearAllTimers();
            
            if (this.messageCheckInterval) {
                clearInterval(this.messageCheckInterval);
                this.messageCheckInterval = null;
            }
            
            this.updateUI('stopped');
            this.saveRunningState();
            this.addMessageToHistory('system', 'System', 'WarmChat stopped', 'stopped');
        }

        showLoadingState() {
            const startBtn = document.getElementById('start-warmer');
            const stopBtn = document.getElementById('stop-warmer');
            const loadingBtn = document.getElementById('loading-warmer');
            
            if (startBtn) startBtn.style.display = 'none';
            if (stopBtn) stopBtn.style.display = 'none';
            if (loadingBtn) loadingBtn.style.display = 'flex';
        }

        hideLoadingState() {
            const startBtn = document.getElementById('start-warmer');
            const stopBtn = document.getElementById('stop-warmer');
            const loadingBtn = document.getElementById('loading-warmer');
            
            if (loadingBtn) loadingBtn.style.display = 'none';
            if (this.isRunning) {
                if (stopBtn) stopBtn.style.display = 'flex';
            } else {
                if (startBtn) startBtn.style.display = 'flex';
            }
        }

        validateStarterSettings() {
            if (this.settings.mode === 'starter' && !this.settings.target) {
                this.addMessageToHistory('system', 'Error', 'Please add target number for Starter mode', 'error');
                return false;
            }
            return true;
        }

        startMessageListener() {
            // Clear existing interval if any
            if (this.messageCheckInterval) {
                clearInterval(this.messageCheckInterval);
            }
            
            this.messageCheckInterval = setInterval(async () => {
                if (!this.isRunning) return;
                await this.checkUnreadMessages();
            }, 5000);
        }

        async checkUnreadMessages() {
            if (!this.isWAPIInjected) return;
            
            try {
                const unreadMessages = await this.getUnreadMessages();
                
                for (const message of unreadMessages) {
                    if (!this.isRunning) break;
                    
                    const messageId = `${message.from}_${message.timestamp}_${message.body}`;
                    
                    if (this.processedMessages.has(messageId)) {
                        continue;
                    }
                    
                    this.processedMessages.add(messageId);
                    await this.saveRunningState();
                    
                    await this.processIncomingMessage(message);
                }
                
            } catch (error) {
                console.error('❌ Error checking messages:', error);
            }
        }

        async processIncomingMessage(message) {
            const sender = message.from;
            const messageBody = message.body.toLowerCase().trim();
            const originalMessage = message.body;
            
            console.log(`📩 Received message from ${sender}: "${originalMessage}"`);
            
            this.addMessageToHistory('received', sender, originalMessage, 'received');
            
            const matchingRule = this.findMatchingRule(messageBody);
            
            if (matchingRule) {
                console.log(`✅ Found matching rule for message: "${originalMessage}"`);
                console.log(`🔑 Matching keyword found, response: ${matchingRule.response}`);
                
                if (!this.canSendToTarget(sender)) {
                    console.log(`🎯 Cannot reply to ${sender}, reached daily limit`);
                    this.addMessageToHistory('system', 'Limit', `Cannot reply to ${this.formatNumber(sender)} - daily limit reached`, 'warning');
                    return;
                }
                
                // Buka dan baca chat terlebih dahulu
                const readSuccess = await this.openAndReadChat(sender);
                
                if (!readSuccess) {
                    this.addMessageToHistory('system', 'Error', `Failed to read chat from ${sender}`, 'error');
                    return;
                }

                console.log(`✅ Successfully opened and read chat from ${sender}`);
                
                const delayTime = this.getReplyDelay();
                console.log(`⏳ Scheduling auto-reply in ${delayTime} seconds...`);
                
                this.addMessageToHistory('reply', sender, matchingRule.response, 'scheduled');

                // Gunakan setTimeout untuk delay yang lebih reliable
                setTimeout(async () => {
                    if (!this.isRunning) {
                        console.log(`❌ WarmChat not running, cancelling reply to ${sender}`);
                        return;
                    }

                    try {
                        console.log(`🕒 Time to send auto-reply to ${sender}`);
                        console.log(`💬 Response: ${matchingRule.response}`);
                        
                        const success = await this.sendMessage(sender, matchingRule.response);
                        
                        if (success) {
                            this.incrementTargetMessageCount(sender);
                            await this.saveRunningState();
                            this.updateMessageHistoryStatus('sent');
                            console.log(`✅ Successfully auto-replied to ${sender}`);
                            
                            // Tambahkan ke history sebagai sent
                            this.addMessageToHistory('sent', sender, matchingRule.response, 'sent');
                        } else {
                            this.updateMessageHistoryStatus('failed');
                            console.error(`❌ Failed to send auto-reply to ${sender}`);
                        }
                    } catch (error) {
                        console.error(`💥 Error sending auto-reply:`, error);
                        this.updateMessageHistoryStatus('error');
                    }
                }, delayTime * 1000);
                
            } else {
                console.log(`❌ No matching rule found for message: "${originalMessage}"`);
                console.log(`🔍 Message body: "${messageBody}"`);
                // Still open and read the chat even if no reply is sent
                await this.openAndReadChat(sender);
            }
        }

        findMatchingRule(messageBody) {
            const lowerMessage = messageBody.toLowerCase();
            console.log(`🔍 Searching for matching rules for: "${lowerMessage}"`);
            
            // Untuk mode receiver, gunakan semua flow tanpa batasan bahasa
            let availableFlows = this.conversationFlows;
            
            if (this.settings.mode === 'starter') {
                // Untuk mode starter, filter berdasarkan bahasa setting
                if (this.settings.language !== 'both') {
                    availableFlows = this.conversationFlows.filter(flow => 
                        flow.language === this.settings.language
                    );
                }
            }
            
            if (availableFlows.length === 0) {
                availableFlows = this.conversationFlows;
            }
            
            console.log(`🔍 Checking ${availableFlows.length} available flows`);
            
            for (const flow of availableFlows) {
                console.log(`🔍 Checking flow: ${flow.name} (${flow.language})`);
                
                for (const rule of flow.rules) {
                    for (const keyword of rule.keywords) {
                        const lowerKeyword = keyword.toLowerCase();
                        if (lowerMessage.includes(lowerKeyword)) {
                            console.log(`✅ Found matching keyword: "${keyword}" in message`);
                            const response = this.getRandomMessage(rule.responses);
                            console.log(`🎯 Generated response: ${response}`);
                            return {
                                ...rule,
                                response: response
                            };
                        }
                    }
                }
            }
            
            console.log(`❌ No matching rules found for message`);
            return null;
        }

        getReplyDelay() {
            const minDelay = parseInt(document.getElementById('reply-min-delay')?.value || 30);
            const maxDelay = parseInt(document.getElementById('reply-max-delay')?.value || 60);
            return Math.floor(Math.random() * (maxDelay - minDelay + 1)) + minDelay;
        }

        addMessageToHistory(type, contact, message, status) {
            const historyEntry = {
                timestamp: Date.now(),
                type: type,
                contact: contact,
                message: message,
                status: status
            };
            
            this.messageHistory.push(historyEntry);
            
            if (this.messageHistory.length > 100) {
                this.messageHistory = this.messageHistory.slice(-100);
            }
            
            this.saveRunningState();
        }

        updateMessageHistoryStatus(status) {
            if (this.messageHistory.length > 0) {
                this.messageHistory[this.messageHistory.length - 1].status = status;
            }
        }

        async injectWAPIScript() {
            try {
                await new Promise((resolve, reject) => {
                    chrome.runtime.sendMessage({ action: "injectWAPI" }, (response) => {
                        if (chrome.runtime.lastError) {
                            reject(new Error(chrome.runtime.lastError.message));
                        } else {
                            resolve(response);
                        }
                    });
                });

                await this.waitForWWebJS();
                this.isWAPIInjected = true;
                return true;
            } catch (error) {
                console.error('WWebJS injection failed:', error);
                return false;
            }
        }

        async waitForWWebJS() {
            return new Promise((resolve, reject) => {
                let attempts = 0;
                const maxAttempts = 20;
                
                const checkWWebJS = () => {
                    attempts++;
                    chrome.runtime.sendMessage({
                        action: "executeScript",
                        scriptType: "checkWWebJS"
                    }, (response) => {
                        if (response && response.available) {
                            resolve(true);
                        } else if (attempts >= maxAttempts) {
                            reject(new Error('WWebJS initialization timeout'));
                        } else {
                            setTimeout(checkWWebJS, 1000);
                        }
                    });
                };
                checkWWebJS();
            });
        }

        async sendMessage(chatId, message) {
            try {
                return await this.sendMessageViaChromeAPI(chatId, message);
            } catch (error) {
                console.error('Send message failed:', error);
                return false;
            }
        }

        async sendMessageViaChromeAPI(chatId, message) {
            return new Promise((resolve, reject) => {
                const formattedChatId = chatId.includes('@') ? chatId : `${chatId}@c.us`;
                
                const timeoutId = setTimeout(() => {
                    reject(new Error('Send message timeout'));
                }, 30000);
                
                chrome.runtime.sendMessage({
                    action: "executeScript",
                    scriptType: "sendMessage", 
                    chatId: formattedChatId,
                    message: message
                }, (response) => {
                    clearTimeout(timeoutId);
                    
                    if (chrome.runtime.lastError) {
                        reject(new Error(chrome.runtime.lastError.message));
                        return;
                    }
                    
                    if (response && response.success === true) {
                        resolve(true);
                    } else {
                        reject(new Error(response?.error || 'Send failed'));
                    }
                });
            });
        }

        async getUnreadMessages() {
            if (!this.isWAPIInjected) return [];
            return new Promise((resolve) => {
                const timeoutId = setTimeout(() => {
                    resolve([]);
                }, 15000);
                
                chrome.runtime.sendMessage({
                    action: "executeScript",
                    scriptType: "getUnreadMessages"
                }, (response) => {
                    clearTimeout(timeoutId);
                    
                    if (chrome.runtime.lastError) {
                        resolve([]);
                        return;
                    }
                    
                    if (response && Array.isArray(response.messages)) {
                        resolve(response.messages);
                    } else {
                        resolve([]);
                    }
                });
            });
        }

        async openAndReadChat(chatId) {
            try {
                return new Promise((resolve, reject) => {
                    const timeoutId = setTimeout(() => {
                        reject(new Error('Open chat timeout'));
                    }, 15000); // Reduced timeout to 15 seconds
                    
                    chrome.runtime.sendMessage({
                        action: "executeScript",
                        scriptType: "openAndReadChat",
                        chatId: chatId
                    }, (response) => {
                        clearTimeout(timeoutId);
                        
                        if (chrome.runtime.lastError) {
                            reject(new Error(chrome.runtime.lastError.message));
                            return;
                        }
                        
                        if (response && response.success === true) {
                            resolve(true);
                        } else {
                            reject(new Error(response?.error || 'Failed to open chat'));
                        }
                    });
                });
                
            } catch (error) {
                console.error('❌ Error opening chat:', error);
                return false;
            }
        }

        updateUI(status) {
            const statusElement = document.getElementById('warmer-status');
            const startBtn = document.getElementById('start-warmer');
            const stopBtn = document.getElementById('stop-warmer');
            const loadingBtn = document.getElementById('loading-warmer');
            const modeToggle = document.getElementById('mode-toggle');
            const languageSelect = document.getElementById('language-select');
            const targetInput = document.getElementById('target-number');
            const dailyMessageInput = document.getElementById('daily-message-per-target');
            const workStartInput = document.getElementById('work-start');
            const workEndInput = document.getElementById('work-end');
            const replyMinDelay = document.getElementById('reply-min-delay');
            const replyMaxDelay = document.getElementById('reply-max-delay');
            
            if (!statusElement) return;
            
            const statusIcon = statusElement.querySelector('.warmchat-status-icon');
            const statusTitle = statusElement.querySelector('.warmchat-status-title');
            const statusDesc = statusElement.querySelector('.warmchat-status-desc');
            
            if (status === 'running') {
                statusElement.className = 'warmchat-status running';
                if (statusIcon) statusIcon.textContent = '🟢';
                if (statusTitle) statusTitle.textContent = 'Status: Running';
                if (statusDesc) statusDesc.textContent = `${this.settings.mode === 'starter' ? 'Precision timers active' : 'Auto-reply active'}`;
                
                // Disable all inputs
                if (modeToggle) modeToggle.disabled = true;
                if (languageSelect) languageSelect.disabled = true;
                if (targetInput) targetInput.disabled = true;
                if (dailyMessageInput) dailyMessageInput.disabled = true;
                if (workStartInput) workStartInput.disabled = true;
                if (workEndInput) workEndInput.disabled = true;
                if (replyMinDelay) replyMinDelay.disabled = true;
                if (replyMaxDelay) replyMaxDelay.disabled = true;
                
                // Add disabled class to toggle
                const toggleLabel = document.querySelector('.warmchat-toggle');
                if (toggleLabel) toggleLabel.classList.add('warmchat-toggle-disabled');
                
                // Update mode description
                const modeDesc = document.getElementById('mode-description');
                if (modeDesc) {
                    modeDesc.innerHTML = `${this.settings.mode === 'starter' ? 
                        'Start conversations with target' : 
                        'Auto-reply to incoming messages'}
                    <div class="warmchat-mode-locked">🔒 Mode locked while running</div>`;
                }
                
            } else {
                statusElement.className = 'warmchat-status stopped';
                if (statusIcon) statusIcon.textContent = '🔴';
                if (statusTitle) statusTitle.textContent = 'Status: Stopped';
                if (statusDesc) statusDesc.textContent = 'Click Start to begin warming';
                
                // Enable all inputs
                if (modeToggle) modeToggle.disabled = false;
                if (languageSelect) languageSelect.disabled = false;
                if (targetInput) targetInput.disabled = false;
                if (dailyMessageInput) dailyMessageInput.disabled = false;
                if (workStartInput) workStartInput.disabled = false;
                if (workEndInput) workEndInput.disabled = false;
                if (replyMinDelay) replyMinDelay.disabled = false;
                if (replyMaxDelay) replyMaxDelay.disabled = false;
                
                // Remove disabled class from toggle
                const toggleLabel = document.querySelector('.warmchat-toggle');
                if (toggleLabel) toggleLabel.classList.remove('warmchat-toggle-disabled');
                
                // Update mode description
                const modeDesc = document.getElementById('mode-description');
                if (modeDesc) {
                    modeDesc.textContent = `${this.settings.mode === 'starter' ? 
                        'Start conversations with target' : 
                        'Auto-reply to incoming messages'}`;
                }
            }
            
            // Update button visibility
            if (startBtn) startBtn.style.display = status === 'running' ? 'none' : 'flex';
            if (stopBtn) stopBtn.style.display = status === 'running' ? 'flex' : 'none';
            if (loadingBtn) loadingBtn.style.display = 'none';
        }

        delay(ms) {
            return new Promise(resolve => setTimeout(resolve, ms));
        }

        truncateText(text, length) {
            if (!text) return '';
            return text.length > length ? text.substring(0, length) + '...' : text;
        }

        formatNumber(number) {
            const cleanNumber = number.replace('@c.us', '');
            return cleanNumber.length > 8 ? cleanNumber.substring(0, 8) + '...' : cleanNumber;
        }

        closePanel() {
            const panel = document.getElementById('warmchat-panel');
            if (panel) panel.remove();
        }

        toggleMinimize() {
            const panel = document.getElementById('warmchat-panel');
            const body = panel.querySelector('.warmchat-body');
            const minimizeBtn = panel.querySelector('.warmchat-minimize');
            
            if (panel.classList.contains('minimized')) {
                panel.classList.remove('minimized');
                body.style.display = 'block';
                minimizeBtn.textContent = '−';
                minimizeBtn.title = 'Minimize';
            } else {
                panel.classList.add('minimized');
                body.style.display = 'none';
                minimizeBtn.textContent = '+';
                minimizeBtn.title = 'Expand';
            }
        }

        clearHistory() {
            this.messageHistory = [];
            this.dailySchedule = [];
            this.targetCounters.clear();
            this.todayMessages = [];
            this.clearAllTimers();
            this.renderDailySchedule();
            this.saveRunningState();
        }

        refreshSchedule() {
            this.calculateDailySchedule();
            if (this.isRunning && this.settings.mode === 'starter') {
                this.setupPrecisionTimers();
            }
            this.addMessageToHistory('system', 'System', 'Schedule refreshed', 'success');
        }
    }

    let warmerInstance = null;

    function initializeWarmer() {
        if (window.location.href.includes('web.whatsapp.com')) {
            if (!warmerInstance) {
                warmerInstance = new WarmChat();
                window.warmChat = warmerInstance;
            }
        }
    }

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === "openPanel") {
            if (!warmerInstance) {
                initializeWarmer();
            } else {
                warmerInstance.injectPanel();
            }
            sendResponse({ success: true });
        }
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initializeWarmer);
    } else {
        setTimeout(initializeWarmer, 1000);
    }

})();