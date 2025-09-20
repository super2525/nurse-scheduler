/* \pages\userpreference.js */

// เรียกใช้เมื่อ DOM พร้อม
$(function() {
    // === 1. ฟังก์ชันหลักสำหรับ Initialize Form ===
    async function initUserPreferenceForm() {
        try {
            // 1.1  user preference structure from the server
            const structureResponse = await apiCall(
                '/systemconfig/configstructure',
                { data: { configType: 'User:Config' }, method: 'POST' }, // ส่ง configType ผ่าน `data` สำหรับ GET
                null // ไม่แสดง success notify
            );

            console.log('userPreferenceStructure: ',structureResponse);
            if (!structureResponse || structureResponse.length === 0) {
                DevExpress.ui.notify('No preference structure found. Please contact admin.', 'warning', 3000);
                return; // ไม่ต้องทำอะไรต่อ
            }

            // 1.2  current user preferences
            const userConfigvalue = await apiCall(
                '/userconfig/preferences',
                { method: 'GET' },
                null // ไม่แสดง success notify
            );

            console.log('UserConfigValue: ',userConfigvalue);
            // 1.3 Prepare formData for dxForm
            const formData = { ...userConfigvalue };

            // 1.4 Build dynamic form items
            const formItems = window.buildDynamicFormItems(structureResponse, { readOnly: false });

            // 1.5 Add Save button to the form
            formItems.push({
                itemType: "button",
                horizontalAlignment: "center",
                buttonOptions: {
                    text: "Save",
                    icon: "save",
                    type: "default",
                    onClick: async () => { // ทำให้ onClick เป็น async
                        const form = $("#preferences-form-container").dxForm("instance");
                        const result = form.validate();
                        if (result.isValid) {
                            const updatedPreferences = form.option("formData");
                            await apiCall("/userconfig/preferences", {
                                method: "POST",
                                data: updatedPreferences
                            }, "User preferences updated successfully.");
                            
                        }
                    }
                }
            });

            // 1.6 Render dxForm
            $("#preferences-form-container").dxForm({
                formData: formData,
                labelLocation: "top",
                items: formItems,
            });

        } catch (err) {
            console.error("Error initializing User Preference Form:", err);
            DevExpress.ui.notify(`Failed to load or display user preferences: ${err.message || "Unknown error"}`,
                "error",
                5000
            );
            // ถ้ามี Error ก็อาจจะแสดงข้อความใน #preferences-form-container แทน form
            $("#preferences-form-container").html('<p style="color:red;">Failed to load user preferences. Please try again later.</p>');
        }
    }

    // === 2. เรียกฟังก์ชันหลักเมื่อ DOM พร้อม ===
    initUserPreferenceForm();
});