from pydantic import BaseModel, EmailStr

class UserRegisterRequest(BaseModel):
    shop_name: str
    email: EmailStr
    password: str

class UserResponse(BaseModel):
    id: str
    shop_id: str
    email: str
    role: str
    message: str
