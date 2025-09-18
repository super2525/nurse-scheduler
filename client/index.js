$(function () {
    const handleServerNotification = (payload) => {
    // Logic การแสดง DevExpress Notify แก่ผู้ใช้
    DevExpress.ui.notify({
      message: `🔔 ${payload.message || 'มีการอัปเดตข้อมูล!'}`,
      type: 'info',
      width: 400, minHeight: 100, displayTime: 5000,
      position: { my: 'right bottom', at: 'right bottom', offset: '-20 -20' }
    }, { direction: 'up-push', position: 'bottom right' });

    // Logic การอัปเดต UI/Auto-refresh (ตามที่คุณได้ออกแบบไว้)
    // ... switch (payload.action) { ... } ...
  };
  // เริ่มการเชื่อมต่อ Socket.IO
  window.initSocket(handleServerNotification, (socketId) => {
        // Callback เมื่อเชื่อมต่อ Socket.IO สำเร็จ
        console.log('index.js: Socket.IO connected with ID:', socketId);
        // เข้าร่วม Room ตาม Role และ User ID ของตัวเอง
        const userId = getLoggedInUserId();
        const userRole = getLoggedInUserRole();
        if (userId) { window.emitSocketEvent('joinRoom', `user-${userId}`); }
        if (userRole === 'Admin' || userRole === 'Manager') { window.emitSocketEvent('joinRoom', 'adminRoom'); }

        // โหลด Notification ที่ค้างอยู่จาก DB
        loadUnreadNotifications(); // <<< ต้องมีฟังก์ชันนี้
    }, () => {
        // Callback เมื่อตัดการเชื่อมต่อ Socket.IO
        console.log('index.js: Socket.IO disconnected.');
    });

  
  let $avatar;
  let isLogged = false;

  // Create Popup for Signup Form
  let signupFormData = {
    username: "",
    password: "",
    email: "",
    phone: "",
    role: "",
    avatar: "",
  };
  $preview = {};
  $("#signup-form").dxPopup({
    title: "Sign Up",
    visible: false,
    width: "60%",
    height: "auto",
    showCloseButton: true,
    dragEnabled: true,
    contentTemplate: function (contentElement) {
      contentElement.append($("<div id='form-container'>"));
      $("#form-container").dxForm({
        formData: signupFormData,
        labelLocation: "top",
        colCount: 2,
        items: [
          {
            dataField: "username",
            label: { text: "Username" },
            validationRules: [{ type: "required" }],
          },
          {
            dataField: "password",
            label: { text: "Password" },
            editorType: "dxTextBox",
            editorOptions: { mode: "password" },
            validationRules: [{ type: "required" }],
          },
          {
            dataField: "confirmPassword",
            label: { text: "Confirm Password" },
            editorType: "dxTextBox",
            editorOptions: { mode: "password" },
            validationRules: [
              { type: "required", message: "Please confirm your password" },
              {
                type: "custom",
                validationCallback: function (e) {
                  const form = $("#form-container").dxForm("instance");
                  const password = form.option("formData").password;
                  return e.value === password;
                },
                message: "Passwords do not match",
              },
            ],
          },
          {
            dataField: "email",
            label: { text: "Email" },
            editorType: "dxTextBox",
            validationRules: [{ type: "required" }, { type: "email" }],
          },
          {
            dataField: "phone",
            label: { text: "Phone Number" },
            editorType: "dxTextBox",
            validationRules: [
              {
                type: "pattern",
                pattern: /^[0-9]{10,}$/,
                message: "Enter valid phone number",
              },
            ],
          },
          {
            dataField: "role",
            label: { text: "Role" },
            editorType: "dxSelectBox",
            editorOptions: {
              items: ["Nurse", "Admin", "Manager"],
              placeholder: "Select a role",
            },
            validationRules: [{ type: "required" }],
          },
          {
            label: { text: "" },
            template: function (data, itemElement) {
              $preview = $("<img>")
                .css({
                  width: "100px",
                  height: "100px",
                  marginTop: "10px",
                  objectFit: "cover",
                  border: "1px solid #ccc",
                  borderRadius: "51%",
                })
                .hide() // ซ่อนจนกว่าจะมีไฟล์
                .appendTo(itemElement);
            },
          },
          {
            dataField: "avatar",
            label: { text: "" },
            template: function (data, itemElement) {
              $("<div>")
                .appendTo(itemElement)
                .dxFileUploader({
                  multiple: false,
                  accept: "image/*",
                  uploadMode: "useForm",
                  onValueChanged: function (e) {
                    const file = e.value[0];

                    if (file && file.size > 2 * 1024 * 1024) {
                      DevExpress.ui.notify(
                        "File size exceeds 2MB",
                        "error",
                        2000
                      );
                      signupFormData.avatarFile = null;
                    } else {
                      signupFormData.avatarFile = file;

                      if (file) {
                        const reader = new FileReader();
                        reader.onload = function (event) {
                          $preview.attr("src", event.target.result).show();
                        };
                        reader.readAsDataURL(file);
                      } else {
                        $preview.hide();
                      }
                    }
                  },
                });
            },
          },
          {
            itemType: "group",
          },
          {
            itemType: "button",
            horizontalAlignment: "center",
            buttonOptions: {
              text: "Submit",
              type: "default",
              useSubmitBehavior: false,
              onClick: function () {
                const form = $("#form-container").dxForm("instance");
                const result = form.validate();
                if (result.isValid) {
                  const data = form.option("formData");

                  // สร้าง FormData สำหรับส่งไป backend
                  const formDataToSend = new FormData();
                  formDataToSend.append("username", data.username);
                  formDataToSend.append("password", data.password);
                  formDataToSend.append("email", data.email);
                  formDataToSend.append("phone", data.phone);
                  formDataToSend.append("role", data.role);
                  formDataToSend.append("displayName", data.displayName || data.username);
                  formDataToSend.append("fullName", data.fullName || '');
                  formDataToSend.append("address", data.address || '');                  

                  if (data.avatarFile) {
                    formDataToSend.append("avatar", data.avatarFile);
                  }
                  
                  const isFormData = formDataToSend instanceof FormData;
                try {
                  const response = commonApi('/users/signup', 
                    {
                      method: 'POST',
                      data: formDataToSend
                    });
                  if (response.result === "success") {
                    DevExpress.ui.notify(
                      { message: "Signup successful!", type: "success" },
                      { position: "center", direction: "up-push" }
                    );
                    $("#signup-form").dxPopup("instance").hide();
                  } else {
                    DevExpress.ui.notify(
                      { message: response.message, type: "warning" },
                      { position: "center", direction: "up-push" }
                    );
                  }
                } catch (err) {
                  DevExpress.ui.notify(
                    "Signup failed: " + (err.message || err),
                    "error",
                    3000
                  );
                }
              }
            },
          },
        }
        ],
      });
    },
  });

  function showSignupPopup() {
    $("#signup-form").dxPopup("instance").show();
  }

  const drawer = $("#drawer").dxDrawer({
      minSize: 37,
      height: 400,
      revealMode: "expand",
      openedStateMode: "overlap",
      template: function () {
        const $list = $("<div/>").dxList({
          items: [
            {
              id: 1,
              text: "Dashboard",
              icon: "mediumiconslayout",
              filePath: "dashboard",
            },
            {
              id: 2,
              text: "System Settings",
              icon: "checklist",
              filePath: "systemconfig",
            }
          ],
          width: 200,
          selectionMode: "single",
          onSelectionChanged: function (e) {
            if (e.addedItems[0].id > 0) {
              // try to get listitems index
              $("#view").load(
                "./pages/" + e.addedItems[0].filePath + ".html",
                function () {
                  $.getScript("./pages/" + e.addedItems[0].filePath + ".js");
                }
              );

              drawer.hide();
            }
          },
        });
        return $list;
      },
    })
    .dxDrawer("instance");

  $("#toolbar").dxToolbar({
    items: [
      {
        location: "before",
        widget: "dxButton",
        options: {
          icon: "menu",
          onClick: function () {
            drawer.toggle();
          },
        },
      },
      {
        location: "after",
        widget: "dxDropDownButton",
        options: {
          text: "Account",
          icon: "user",
          items: [
            { id: 1, name: "Login" },
            { id: 2, name: "Signup" },
          ],
          displayExpr: "name",
          keyExpr: "id",
          onItemClick: function (e) {
            if (e.itemData.name === "Signup") {
              showSignupPopup();
            } else {
              showLoginPopup();
            }
          },
        },
      },
    ],
  });
  const loginFormData = {
    username: "",
    password: "",
  };

  $("#login-form")
    .dxPopup({
      title: "Login",
      visible: false,
      width: "60%",
      height: "auto",
      showCloseButton: true,
      dragEnabled: true,
      contentTemplate: function (contentElement) {
        contentElement.append($("<div id='login-container'>"));
        $("#login-container").dxForm({
          formData: loginFormData,
          labelLocation: "top",
          items: [
            {
              dataField: "username",
              label: { text: "Username" },
              validationRules: [{ type: "required" }],
            },
            {
              dataField: "password",
              label: { text: "Password" },
              editorType: "dxTextBox",
              editorOptions: { mode: "password" },
              validationRules: [{ type: "required" }],
            },
            {
              itemType: "button",
              horizontalAlignment: "center",
              buttonOptions: {
                text: "Login",
                type: "default",
                onClick: async function () {
                  const form = $("#login-container").dxForm("instance");
                  const result = form.validate();
                  if (result.isValid) {
                    const data = form.option("formData");
                    try {
                      const response = await commonApi('/users/authenticate',
                        {
                          method: 'POST',
                          data: {
                            username: data.username,
                            password: data.password
                          }
                        });
                      if (response.result === "success") {
                        localStorage.setItem("token", response.data.token);
                        updateAccountButton({ username: data.username, avatar: response.avatar });
                        DevExpress.ui.notify(
                          { message: "Login successful!", type: "success" },
                          { position: "center", direction: "up-push" }
                        );
                        $("#login-form").dxPopup("instance").hide();
                        connectSocket(); // เชื่อมต่อ Socket.IO หลังจากล็อกอินสำเร็จ
                      } else {
                        DevExpress.ui.notify(
                          { message: response.message, type: "warning" },
                          { position: "center", direction: "up-push" }
                        );
                        localStorage.removeItem("token");
                        disconnectSocket(); // ตัดการเชื่อมต่อ Socket.IO ถ้ามี
                      }
                    } catch (err) {
                      DevExpress.ui.notify(
                        "Invalid username or password",
                        "error",
                        3000
                      );
                    }
                  }
                },
              },
            },
          ],
        });
      },
    })
    .dxPopup("instance");

  function showLoginPopup() {
    try {
      $("#login-form").dxPopup("instance").show();
    } catch {
      console.log("login Data: ");
    }
  }

  function updateAccountButton(userInfo) {
    const avatarUrl = userInfo.avatar || "default-avatar.png";
    const src = IMG_URL + avatarUrl;

    const toolbar = $("#toolbar").dxToolbar("instance");

    // 🔁 เคลียร์ items ด้านขวาทั้งหมดก่อนใส่ใหม่ (เฉพาะส่วน after)
    toolbar.option(
      "items",
      toolbar.option("items").filter((item) => item.location !== "after")
    );

    // ✅ เพิ่ม Avatar (ก่อนปุ่ม)
    toolbar.option("items").push({
      location: "after",
      template: function () {
        return $("<img>").attr("src", src).css({
          width: 36,
          height: 36,
          borderRadius: "50%",
          objectFit: "cover",
          marginRight: "10px",
        });
      },
    });

    // ✅ ตามด้วย dxDropDownButton
    toolbar.option("items").push({
      location: "after",
      widget: "dxDropDownButton",
      options: {
        text: userInfo.username,
        stylingMode: "text",
        displayExpr: "name",
        keyExpr: "id",
        width: 150,
        items: [
          { id: 1, name: "Profile" },
          { id: 2, name: "User Preference" },
          { id: 3, name: "Change Password"},
          { id: 4, name: "Logout" },
        ],
        onItemClick: function (e) {
          if (e.itemData.name === "Logout") {
            localStorage.removeItem("token");
            location.reload();
          } else if (e.itemData.id === 3) {
            $("#view").load("./pages/changepassword.html", function () {
              $.getScript("./pages/changepassword.js");
            });
          } else {
            const pageName = e.itemData.name.toLowerCase().replace(/\s/g, ''); // แปลงชื่อเป็นตัวพิมพ์เล็กและลบช่องว่าง
            $("#view").load(`./pages/${pageName}.html`, function () {
              $.getScript(`./pages/${pageName}.js`);
            });
          }
        },
      },
    });

    // 🔄 อัปเดต toolbar ทั้งหมด
    toolbar.repaint();
  }
});
