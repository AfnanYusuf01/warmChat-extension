// background.js - WarmChat Pro Background Script dengan License System
chrome.runtime.onInstalled.addListener(() => {
  console.log('WarmChat Pro Extension Installed');
  
  // Initialize default settings
  chrome.storage.local.get(['warmerSettings', 'licenseData'], (result) => {
    if (!result.warmerSettings) {
      const defaultSettings = {
        minDelay: 30,
        maxDelay: 60,
        dailyMessagePerTarget: 50,
        workStart: '09:00',
        workEnd: '21:00',
        target: '',
        mode: 'starter',
        language: 'indonesia'
      };
      chrome.storage.local.set({ warmerSettings: defaultSettings });
    }
    
    // Initialize license data jika belum ada
    if (!result.licenseData) {
      const deviceId = 'wc-' + Math.random().toString(36).substr(2, 9) + '-' + Date.now().toString(36);
      const licenseData = {
        deviceId: deviceId,
        licenseKey: '',
        isValid: false,
        isActive: false,
        lastValidation: null,
        daysRemaining: 0,
        subscription: null
      };
      chrome.storage.local.set({ licenseData: licenseData });
    }
  });
});

// Handle extension icon click
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.url?.includes('web.whatsapp.com')) {
    try {
      // Inject content script if not already injected
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
      
      // Send message to open panel
      await chrome.tabs.sendMessage(tab.id, { action: "openPanel" });
    } catch (error) {
      console.error('Error injecting content script:', error);
      
      // If content script is not ready, try to inject it again
      try {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['content.js']
        });
        
        // Wait a bit for content script to initialize
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        await chrome.tabs.sendMessage(tab.id, { action: "openPanel" });
      } catch (retryError) {
        console.error('Retry failed:', retryError);
      }
    }
  } else {
    // If not on WhatsApp, show notification
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'WarmChat Pro',
      message: 'Please open WhatsApp Web to use this extension'
    });
  }
});

// Enhanced message listener dengan license system
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('🔄 Background received message:', request.action, request);
  
  // Handle license operations
  if (request.action === "validateLicense") {
    console.log('🔐 Validating license:', request.licenseKey);
    validateLicense(request.licenseKey).then(result => {
      console.log('🔐 License validation result:', result);
      sendResponse(result);
    }).catch(error => {
      console.error('🔐 License validation error:', error);
      sendResponse({ 
        success: false, 
        error: error.message,
        licenseData: null 
      });
    });
    return true; // Important: return true to indicate async response
  }
  
  if (request.action === "getLicenseInfo") {
    console.log('🔐 Getting license info');
    chrome.storage.local.get(['licenseData'], (result) => {
      console.log('🔐 License info retrieved:', result.licenseData);
      sendResponse({ 
        success: true, 
        licenseData: result.licenseData || {} 
      });
    });
    return true;
  }
  
  if (request.action === "clearLicense") {
    console.log('🔐 Clearing license');
    chrome.storage.local.get(['licenseData'], (result) => {
      const currentData = result.licenseData || {};
      const deviceId = currentData.deviceId || generateDeviceId();
      const clearedData = {
        deviceId: deviceId,
        licenseKey: '',
        isValid: false,
        isActive: false,
        lastValidation: null,
        daysRemaining: 0,
        subscription: null
      };
      chrome.storage.local.set({ licenseData: clearedData }, () => {
        console.log('🔐 License cleared successfully');
        sendResponse({ 
          success: true,
          licenseData: clearedData 
        });
      });
    });
    return true;
  }
  
  // Handle settings operations
  if (request.action === "saveSettings") {
    chrome.storage.local.set({ warmerSettings: request.settings }, () => {
      sendResponse({ success: true });
    });
    return true;
  }
  
  if (request.action === "loadSettings") {
    chrome.storage.local.get(['warmerSettings'], (result) => {
      sendResponse({ settings: result.warmerSettings || {} });
    });
    return true;
  }
  
  if (request.action === "getRunningState") {
    chrome.storage.local.get(['warmerRunningState'], (result) => {
      sendResponse({ runningState: result.warmerRunningState || {} });
    });
    return true;
  }
  
  if (request.action === "saveRunningState") {
    chrome.storage.local.set({ warmerRunningState: request.runningState }, () => {
      sendResponse({ success: true });
    });
    return true;
  }
  
  // Handle WAPI injection
  if (request.action === "injectWAPI") {
    injectWAPIScript(sender.tab?.id).then(success => {
      sendResponse({ success: success });
    }).catch(error => {
      console.error('❌ WAPI injection error:', error);
      sendResponse({ success: false, error: error.message });
    });
    return true;
  }

  // Handle script execution requests
  if (request.action === "executeScript" && sender.tab) {
    console.log('🔄 Executing script in background...', request.scriptType);
    
    const scriptType = request.scriptType;
    
    if (scriptType === 'sendMessage') {
      executeSendMessageScript(sender.tab.id, request, sendResponse);
    } else if (scriptType === 'getUnreadMessages') {
      executeGetUnreadMessagesScript(sender.tab.id, request, sendResponse);
    } else if (scriptType === 'checkWWebJS') {
      executeCheckWWebJSScript(sender.tab.id, request, sendResponse);
    } else if (scriptType === 'openAndReadChat') {
      executeOpenAndReadChatScript(sender.tab.id, request, sendResponse);
    } else {
      sendResponse({ success: false, error: 'Unknown script type: ' + scriptType });
    }
    
    return true;
  }
  
  if (request.action === "getTabId") {
    sendResponse({ tabId: sender.tab?.id });
    return true;
  }
  
  if (request.action === "ping") {
    sendResponse({ success: true, message: 'pong', timestamp: Date.now() });
    return true;
  }
  
  // Return false for messages we don't handle
  return false;
});

// ============================================================================
// LICENSE VALIDATION FUNCTIONS
// ============================================================================

async function validateLicense(licenseKey) {
  return new Promise(async (resolve, reject) => {
    try {
      console.log('🔐 Starting license validation process...');
      
      // Get device ID from storage
      const result = await chrome.storage.local.get(['licenseData']);
      const licenseData = result.licenseData || {};
      let deviceId = licenseData.deviceId;
      
      // Generate new device ID if not exists
      if (!deviceId) {
        deviceId = generateDeviceId();
        console.log('🔐 Generated new device ID:', deviceId);
      }
      
      const requestBody = {
        licenseKey: licenseKey.trim(),
        deviceId: deviceId,
        appCode: 'APP-Z4SS-4PLU-0OCK'
      };
      
      console.log('🔐 Sending license validation request:', requestBody);
      
      const response = await fetch('http://localhost:5001/api/license/validate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody)
      });
      
      console.log('🔐 License API response status:', response.status);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      console.log('🔐 License validation API response:', data);
      
      if (data.success) {
        // Update license data in storage
        const updatedLicenseData = {
          deviceId: deviceId,
          licenseKey: licenseKey.trim(),
          isValid: data.data.isValid,
          isActive: data.data.isActive,
          lastValidation: new Date().toISOString(),
          daysRemaining: data.data.daysRemaining || 0,
          subscription: data.data.subscription,
          deviceInfo: data.data.deviceInfo,
          appInfo: data.data.appInfo
        };
        
        console.log('🔐 Saving updated license data:', updatedLicenseData);
        
        await chrome.storage.local.set({ licenseData: updatedLicenseData });
        
        resolve({
          success: true,
          licenseData: updatedLicenseData,
          message: data.message
        });
      } else {
        console.log('🔐 License validation failed:', data.message);
        
        // Clear invalid license data but keep deviceId
        const clearedLicenseData = {
          deviceId: deviceId,
          licenseKey: '',
          isValid: false,
          isActive: false,
          lastValidation: null,
          daysRemaining: 0,
          subscription: null
        };
        
        await chrome.storage.local.set({ licenseData: clearedLicenseData });
        
        resolve({
          success: false,
          message: data.message || 'License validation failed',
          licenseData: clearedLicenseData
        });
      }
      
    } catch (error) {
      console.error('❌ License validation error:', error);
      
      // Get current device ID for error case
      const result = await chrome.storage.local.get(['licenseData']);
      const currentData = result.licenseData || {};
      const deviceId = currentData.deviceId || generateDeviceId();
      
      const errorLicenseData = {
        deviceId: deviceId,
        licenseKey: '',
        isValid: false,
        isActive: false,
        lastValidation: null,
        daysRemaining: 0
      };
      
      await chrome.storage.local.set({ licenseData: errorLicenseData });
      
      reject(new Error(`License validation failed: ${error.message}`));
    }
  });
}

function generateDeviceId() {
  return 'wc-' + Math.random().toString(36).substr(2, 9) + '-' + Date.now().toString(36);
}

// ============================================================================
// WWebJS INJECTION FUNCTIONS
// ============================================================================

async function injectWAPIScript(tabId) {
  return new Promise((resolve, reject) => {
    if (!tabId) {
      // If no tabId provided, find active WhatsApp tab
      chrome.tabs.query({ url: '*://web.whatsapp.com/*' }, (tabs) => {
        if (tabs.length === 0) {
          reject(new Error('No WhatsApp Web tab found'));
          return;
        }
        tabId = tabs[0].id;
        performInjection(tabId, resolve, reject);
      });
    } else {
      performInjection(tabId, resolve, reject);
    }
  });
}

function performInjection(tabId, resolve, reject) {
  console.log('🔄 Injecting WWebJS script into tab:', tabId);
  
  // First, check if WWebJS is already available
  chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: () => {
      return {
        hasWWebJS: typeof window.WWebJS !== 'undefined',
        hasStore: typeof window.Store !== 'undefined',
        hasWAPI: typeof window.WAPI !== 'undefined',
        WWebJSMethods: window.WWebJS ? Object.keys(window.WWebJS) : [],
        StoreMethods: window.Store ? Object.keys(window.Store) : []
      };
    }
  }).then((results) => {
    if (results[0]?.result?.hasWWebJS) {
      console.log('✅ WWebJS already available');
      resolve(true);
      return;
    }
    
    // Inject WWebJS script
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['wa2.js'],
      world: 'MAIN'
    }).then(() => {
      console.log('✅ WWebJS script injected successfully');
      
      // Wait for WWebJS to initialize
      setTimeout(() => {
        // Verify WWebJS is available
        chrome.scripting.executeScript({
          target: { tabId: tabId },
          func: () => {
            return {
              hasWWebJS: typeof window.WWebJS !== 'undefined',
              hasStore: typeof window.Store !== 'undefined',
              hasWAPI: typeof window.WAPI !== 'undefined',
              WWebJSMethods: window.WWebJS ? Object.keys(window.WWebJS) : [],
              StoreMethods: window.Store ? Object.keys(window.Store) : [],
              injectionTime: Date.now()
            };
          }
        }).then((verifyResults) => {
          if (verifyResults[0]?.result?.hasWWebJS) {
            console.log('✅ WWebJS verified and ready:', verifyResults[0].result);
            resolve(true);
          } else {
            console.error('❌ WWebJS not available after injection');
            reject(new Error('WWebJS not available after injection'));
          }
        }).catch(verifyError => {
          console.error('❌ WWebJS verification failed:', verifyError);
          reject(verifyError);
        });
      }, 3000);
      
    }).catch(injectionError => {
      console.error('❌ WWebJS injection failed:', injectionError);
      reject(injectionError);
    });
  }).catch(checkError => {
    console.error('❌ Initial check failed:', checkError);
    reject(checkError);
  });
}

// ============================================================================
// SCRIPT EXECUTION FUNCTIONS
// ============================================================================

function executeCheckWWebJSScript(tabId, request, sendResponse) {
  console.log('🔍 Checking WWebJS availability...');
  
  chrome.scripting.executeScript({
    target: { tabId: tabId },
    world: 'MAIN',
    func: () => {
      try {
        const result = {
          available: !!(window.WWebJS || window.WAPI),
          hasWWebJS: typeof window.WWebJS !== 'undefined',
          hasWAPI: typeof window.WAPI !== 'undefined',
          hasStore: typeof window.Store !== 'undefined',
          WWebJSMethods: window.WWebJS ? Object.keys(window.WWebJS) : [],
          StoreMethods: window.Store ? Object.keys(window.Store) : [],
          timestamp: Date.now()
        };
        
        console.log('WWebJS Check Result:', result);
        return result;
      } catch (error) {
        console.error('WWebJS check error:', error);
        return {
          available: false,
          error: error.message,
          timestamp: Date.now()
        };
      }
    }
  }).then((results) => {
    if (results && results[0]) {
      console.log('✅ WWebJS check completed:', results[0].result);
      sendResponse({ 
        available: results[0].result.available,
        details: results[0].result
      });
    } else {
      console.error('❌ No results from WWebJS check');
      sendResponse({ available: false, error: 'No results from script execution' });
    }
  }).catch(error => {
    console.error('❌ WWebJS check scripting error:', error);
    sendResponse({ available: false, error: error.message });
  });
}

function executeSendMessageScript(tabId, request, sendResponse) {
  console.log('📤 Executing send message script for:', request.chatId);
  console.log('💬 Message preview:', request.message?.substring(0, 50) + '...');
  
  chrome.scripting.executeScript({
    target: { tabId: tabId },
    world: 'MAIN',
    func: (chatId, message) => {
      return new Promise(async (resolve) => {
        try {
          console.log('🔄 Starting send message process...');
          console.log('🎯 Target chat:', chatId);
          console.log('💬 Full message:', message);
          
          // Check if WWebJS is available
          if (typeof window.WWebJS === 'undefined') {
            console.error('❌ WWebJS not available');
            resolve({ 
              success: false, 
              error: 'WWebJS not available',
              timestamp: Date.now()
            });
            return;
          }
          
          // METHOD 1: Try using WWebJS.sendMessage
          try {
            console.log('🔄 Trying WWebJS.sendMessage...');
            const chat = await window.WWebJS.getChat(chatId, { getAsModel: false });
            console.log('✅ Got chat:', chat);
            
            if (!chat) {
              console.error('❌ Chat not found:', chatId);
              resolve({ 
                success: false, 
                error: 'Chat not found: ' + chatId,
                timestamp: Date.now()
              });
              return;
            }
            
            const result = await window.WWebJS.sendMessage(chat, message);
            console.log('✅ Message sent successfully:', result);
            
            resolve({ 
              success: true, 
              messageId: result?.id?._serialized || 'unknown',
              method: 'WWebJS.sendMessage',
              timestamp: Date.now()
            });
            return;
            
          } catch (wwebjsError) {
            console.error('❌ WWebJS.sendMessage failed:', wwebjsError);
          }
          
          // METHOD 2: Try using Store.SendMessage
          try {
            console.log('🔄 Trying Store.SendMessage...');
            if (window.Store && window.Store.SendMessage) {
              const chat = await window.WWebJS.getChat(chatId, { getAsModel: false });
              if (chat) {
                const result = await window.Store.SendMessage.addAndSendMsgToChat(chat, {
                  body: message,
                  type: 'chat'
                });
                console.log('✅ Store.SendMessage result:', result);
                
                resolve({ 
                  success: true, 
                  method: 'Store.SendMessage',
                  timestamp: Date.now()
                });
                return;
              }
            }
          } catch (storeError) {
            console.error('❌ Store.SendMessage failed:', storeError);
          }
          
          // METHOD 3: Fallback to direct chat input
          try {
            console.log('🔄 Trying direct chat input...');
            const chat = await window.WWebJS.getChat(chatId, { getAsModel: false });
            if (chat && chat.sendMessage) {
              const result = await chat.sendMessage(message);
              console.log('✅ Direct chat send result:', result);
              
              resolve({ 
                success: true, 
                method: 'chat.sendMessage',
                timestamp: Date.now()
              });
              return;
            }
          } catch (directError) {
            console.error('❌ Direct chat send failed:', directError);
          }
          
          // All methods failed
          console.error('❌ All send methods failed');
          resolve({ 
            success: false, 
            error: 'All send methods failed',
            timestamp: Date.now()
          });
          
        } catch (error) {
          console.error('❌ Error in send message process:', error);
          resolve({ 
            success: false, 
            error: error.message,
            timestamp: Date.now(),
            stack: error.stack
          });
        }
      });
    },
    args: [request.chatId, request.message]
  }).then((results) => {
    console.log('📨 Send message execution completed - Raw results:', results);
    
    if (results && results[0] && results[0].result) {
      // Handle promise result
      if (results[0].result instanceof Promise) {
        results[0].result.then(finalResult => {
          console.log('✅ Final send message result:', finalResult);
          sendResponse(finalResult);
        }).catch(promiseError => {
          console.error('❌ Send message promise error:', promiseError);
          sendResponse({ 
            success: false, 
            error: promiseError.message,
            timestamp: Date.now()
          });
        });
      } else {
        console.log('✅ Direct send message result:', results[0].result);
        sendResponse(results[0].result);
      }
    } else {
      console.error('❌ No valid results from send message script:', results);
      sendResponse({ 
        success: false, 
        error: 'No valid results from script execution',
        details: results,
        timestamp: Date.now()
      });
    }
  }).catch(error => {
    console.error('❌ Send message scripting API error:', error);
    sendResponse({ 
      success: false, 
      error: error.message,
      timestamp: Date.now()
    });
  });
}

function executeGetUnreadMessagesScript(tabId, request, sendResponse) {
  console.log('🔍 Executing get unread messages script');
  
  chrome.scripting.executeScript({
    target: { tabId: tabId },
    world: 'MAIN',
    func: () => {
      return new Promise((resolve) => {
        try {
          console.log('🔍 Checking for unread messages...');
          
          let unreadMessages = [];
          
          // Approach 1: Using Store (WhatsApp Web internal)
          if (window.Store && window.Store.Chat && window.Store.Chat.getModelsArray) {
            const chats = window.Store.Chat.getModelsArray();
            console.log(`📱 Found ${chats.length} total chats`);
            
            // Filter chats dengan unread messages
            const unreadChats = chats.filter(chat => {
              return chat.unreadCount > 0;
            });
            
            console.log(`📨 Found ${unreadChats.length} chats with unread messages`);
            
            // Process each unread chat
            unreadChats.forEach(chat => {
              try {
                const chatId = chat.id._serialized;
                const isGroup = chatId.endsWith('@g.us');
                const chatName = chat.name || chat.formattedTitle || chatId;
                
                // Get last message
                let lastMessage = null;
                
                if (chat.lastReceivedKey) {
                  lastMessage = window.Store.Msg.get(chat.lastReceivedKey);
                }
                
                // If not available, get from msgs models
                if (!lastMessage && chat.msgs && chat.msgs.models && chat.msgs.models.length > 0) {
                  const messages = chat.msgs.models;
                  // Sort by timestamp (newest first)
                  messages.sort((a, b) => (b.t || 0) - (a.t || 0));
                  lastMessage = messages[0];
                }
                
                if (lastMessage && !lastMessage.__x_isSentByMe && !lastMessage.__x_isRead) {
                  let senderName = chatName;
                  let senderId = chatId;
                  
                  // Handle sender information untuk group
                  if (isGroup && lastMessage.__x_sender) {
                    const sender = lastMessage.__x_sender;
                    senderId = sender._serialized;
                    const contact = window.Store.Contact.get(senderId);
                    senderName = contact ? 
                      (contact.name || contact.pushname || contact.formattedName || senderId.split('@')[0]) : 
                      senderId.split('@')[0];
                  }
                  
                  // Determine message type and content
                  let messageContent = '';
                  if (lastMessage.body) {
                    messageContent = lastMessage.body;
                  } else if (lastMessage.type === 'image') {
                    messageContent = '🖼️ Image';
                  } else if (lastMessage.type === 'video') {
                    messageContent = '🎥 Video';
                  } else if (lastMessage.type === 'audio') {
                    messageContent = '🎵 Audio';
                  } else if (lastMessage.type === 'document') {
                    messageContent = '📄 Document';
                  } else {
                    messageContent = `[${lastMessage.type}]`;
                  }
                  
                  const messageData = {
                    from: senderId,
                    senderName: senderName,
                    body: messageContent,
                    chatId: chatId,
                    chatName: chatName,
                    timestamp: lastMessage.t ? lastMessage.t * 1000 : Date.now(),
                    isGroup: isGroup,
                    messageId: lastMessage.id._serialized,
                    unreadCount: chat.unreadCount,
                    messageType: lastMessage.type
                  };
                  
                  unreadMessages.push(messageData);
                  console.log(`✅ Found unread message from ${senderName}: ${messageContent.substring(0, 50)}...`);
                }
                
              } catch (chatError) {
                console.error('❌ Error processing chat:', chatError);
              }
            });
          }
          
          // Approach 2: Fallback ke WWebJS jika tersedia
          else if (window.WWebJS && window.WWebJS.getUnreadMessages) {
            console.log('🔄 Using WWebJS getUnreadMessages');
            try {
              const wwebjsMessages = window.WWebJS.getUnreadMessages();
              if (Array.isArray(wwebjsMessages)) {
                unreadMessages = wwebjsMessages;
              }
            } catch (wapiError) {
              console.error('❌ WWebJS getUnreadMessages error:', wapiError);
            }
          }
          
          console.log(`🎯 Final unread messages: ${unreadMessages.length}`);
          resolve({ 
            messages: unreadMessages,
            totalFound: unreadMessages.length,
            timestamp: Date.now()
          });
          
        } catch (error) {
          console.error('💥 getUnreadMessages error:', error);
          resolve({ 
            messages: [], 
            error: error.message,
            timestamp: Date.now()
          });
        }
      });
    },
    args: []
  }).then((results) => {
    console.log('📨 Unread messages results:', results);
    if (results && results[0]) {
      // Handle promise result
      if (results[0].result instanceof Promise) {
        results[0].result.then(finalResult => {
          console.log('📦 Final unread messages result:', finalResult);
          sendResponse(finalResult);
        }).catch(error => {
          console.error('❌ Unread messages promise error:', error);
          sendResponse({ 
            messages: [], 
            error: error.message,
            timestamp: Date.now()
          });
        });
      } else {
        console.log('📦 Direct unread messages result:', results[0].result);
        sendResponse(results[0].result);
      }
    } else {
      console.error('❌ No results from unread messages script');
      sendResponse({ 
        messages: [],
        error: 'No results from script execution',
        timestamp: Date.now()
      });
    }
  }).catch(error => {
    console.error('❌ Unread messages scripting API error:', error);
    sendResponse({ 
      messages: [], 
      error: error.message,
      timestamp: Date.now()
    });
  });
}

function executeOpenAndReadChatScript(tabId, request, sendResponse) {
  console.log('🔍 Executing open and read chat script for:', request.chatId);
  
  chrome.scripting.executeScript({
    target: { tabId: tabId },
    world: 'MAIN',
    func: (chatId) => {
      return new Promise(async (resolve) => {
        try {
          console.log('🔄 Opening and reading chat...');
          
          // Check WWebJS availability
          if (typeof window.WWebJS === 'undefined') {
            console.error('❌ WWebJS not available');
            resolve({ success: false, error: 'WWebJS not available' });
            return;
          }
          
          // Buka chat menggunakan WWebJS
          const chat = await window.WWebJS.getChat(chatId, { getAsModel: false });
          console.log('✅ Chat opened:', chat);
          
          if (!chat) {
            console.error('❌ Chat not found:', chatId);
            resolve({ success: false, error: 'Chat not found: ' + chatId });
            return;
          }
          
          // Tandai pesan sebagai sudah dibaca (send seen)
          if (window.WWebJS.sendSeen) {
            await window.WWebJS.sendSeen(chatId);
            console.log('✅ Marked messages as read');
          } else {
            console.log('⚠️ sendSeen not available, skipping read marking');
          }
          
          // Simulasi membaca pesan dengan delay random 2-5 detik
          const readDelay = Math.floor(Math.random() * 3000) + 2000;
          console.log(`⏳ Simulating reading for ${readDelay}ms...`);
          await new Promise(resolve => setTimeout(resolve, readDelay));
          
          console.log('✅ Chat reading completed');
          resolve({ 
            success: true,
            chatId: chatId,
            timestamp: Date.now()
          });
          
        } catch (error) {
          console.error('❌ Error in open and read process:', error);
          resolve({ 
            success: false, 
            error: error.message,
            timestamp: Date.now()
          });
        }
      });
    },
    args: [request.chatId]
  }).then((results) => {
    console.log('📨 Open and read execution completed - Raw results:', results);
    
    if (results && results[0] && results[0].result) {
      const finalResult = results[0].result;
      console.log('✅ Final open and read result:', finalResult);
      sendResponse(finalResult);
    } else {
      console.error('❌ No valid results from open and read script:', results);
      sendResponse({ 
        success: false, 
        error: 'No valid results from open and read script',
        details: results,
        timestamp: Date.now()
      });
    }
  }).catch(error => {
    console.error('❌ Open and read scripting API error:', error);
    sendResponse({ 
      success: false, 
      error: error.message,
      timestamp: Date.now()
    });
  });
}

// Handle tab updates - auto-inject when WhatsApp loads
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url?.includes('web.whatsapp.com')) {
    console.log('🔄 WhatsApp Web loaded, auto-injecting content script...');
    
    // Inject content script
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['content.js']
    }).then(() => {
      console.log('✅ Content script auto-injected successfully');
    }).catch(error => {
      console.log('⚠️ Auto-injection failed (might be already injected):', error);
    });
  }
});

// Handle installation
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('🎉 WarmChat Pro Extension Installed');
    
    // Show welcome notification
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'WarmChat Pro Installed',
      message: 'Open WhatsApp Web to start using the warmer extension!'
    });
  } else if (details.reason === 'update') {
    console.log('🔄 WarmChat Pro Extension Updated');
  }
});

console.log('🚀 WarmChat Pro Background Script LOADED');