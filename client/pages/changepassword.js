// ปุ่มเปิด popup
$(function () {

// dxPopup
const popup = $("#changePasswordPopup").dxPopup({
  title: "Change Password",
  width: 400,
  height: "auto",
  showCloseButton: true,
  visible: false,
  contentTemplate: function () {
    return $("<div>").append(
      $("<div>").attr("id", "changePasswordForm")
    );
  },
  onShown: function () {
    // สร้าง dxForm เมื่อ popup แสดง
    $("#changePasswordForm").dxForm({
      formData: {
        oldPassword: "",
        newPassword: "",
      },
      items: [
        { dataField: "oldPassword", label: { text: "Current Password" }, editorType: "dxTextBox", editorOptions: { mode: "password" } },
        { dataField: "newPassword", label: { text: "New Password" }, editorType: "dxTextBox", editorOptions: { mode: "password" } },
        {
          itemType: "button",
          buttonOptions: {
            text: "Submit",
            type: "success",
            useSubmitBehavior: true,
            onClick: function () {
              const data = $("#changePasswordForm").dxForm("instance").option("formData");
              sendPasswordChange(data);
            }
          }
        }
      ]
    });
  }
}).dxPopup("instance");

// เรียก API
async function sendPasswordChange(data) {  
  return await apicall("/userconfig/change-password", {
    method: "POST",
    data  
  }, "Password changed successfully.");
  return;
}
  popup.show();
});